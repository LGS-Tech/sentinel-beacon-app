const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const express = require('express');
const jwt = require('jsonwebtoken');
const { applySchema } = require('../scripts/setup-postgres');

test('existing database upgrades restore report submission and case loading without replaying seeds', async () => {
  const pg = new PGlite();
  let server;
  const query = async (sql, params) => {
    const r = await pg.query(sql, params);
    return { ...r, rowCount: r.affectedRows ?? r.rows.length };
  };
  // node-postgres accepts multi-statement migration SQL; PGlite uses exec for it.
  const client = { query: sql => pg.exec(sql).then(results => results.at(-1)) };
  try {
    const schema = fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8')
      .replace("  room_regions JSONB NOT NULL DEFAULT '[]'::jsonb,\n", '')
      .replace('CREATE EXTENSION IF NOT EXISTS "pgcrypto";', '')
      .replace(/^ALTER TABLE cases ADD COLUMN IF NOT EXISTS (severity|sub_type|building|room|landmark|note) TEXT;\n/gm, '');
    await pg.exec(schema);
    await pg.exec(fs.readFileSync(path.join(__dirname, '../db/migrations/20261029-organisation-domains.sql'), 'utf8'));
    const poolPath = require.resolve('../db/pool');
    require.cache[poolPath] = { id: poolPath, filename: poolPath, loaded: true, exports: { query } };
    const db = require('../db');
    const orgA = await db.organisations.createOrganisation({ name: 'Report A', slug: 'report-a' });
    const orgB = await db.organisations.createOrganisation({ name: 'Report B', slug: 'report-b' });
    await query("INSERT INTO organisation_domains(domain,organization_id,approved_by) VALUES ('report-a.example',$1,'test'),('report-b.example',$2,'test')", [orgA.id, orgB.id]);
    const users = [];
    for (const [org, role] of [[orgA, 'lead'], [orgA, 'maintainer'], [orgB, 'lead'], [orgA, 'staff']]) {
      users.push(await db.users.createUser({ username: `report-${org.id}-${role}`, name: role,
        email: `${role}@${org === orgA ? 'report-a' : 'report-b'}.example`, password: 'fixture', userType: role }, org.id));
    }
    const dept = await db.departments.createDepartment({ name: 'Report Facilities', slug: 'report-facilities', kind: 'facilities', organizationId: orgA.id });
    const legacy = await query("INSERT INTO cases(title,organization_id,created_by_user_id) VALUES ('Existing customer report',$1,$2) RETURNING id", [orgA.id, users[0].id]);
    const snapshot = async () => (await query('SELECT id, username, email, password, user_type, organization_id FROM users ORDER BY id')).rows;
    const before = await snapshot();
    process.env.JWT_SECRET = 'report-migration-isolated-test';
    const token = user => jwt.sign({ userId: user.id, organizationId: user.organizationId }, process.env.JWT_SECRET);
    const app = express(); app.use(express.json()); app.use(require('../routes'));
    app.use((err, req, res, next) => res.status(500).json({ error: err.message }));
    server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
    async function request(route, user, method = 'GET', body) {
      const r = await fetch(`http://127.0.0.1:${server.address().port}${route}`, { method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token(user)}` },
        body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, body: await r.json() };
    }
    const report = { title: 'Maintenance Case', category: 'Maintenance', severity: 'High', subType: 'Leak',
      building: 'North', room: '201', landmark: 'Stairs', note: 'Water on floor', floor: '2',
      assignedDepartmentId: dept.id, assignedUserId: users[1].id };
    for (const r of [await request('/cases', users[0]), await request('/cases', users[0], 'POST', report)]) {
      assert.equal(r.status, 500); assert.match(r.body.error, /column.*severity.*does not exist/);
    }
    await applySchema(client);
    assert.deepEqual(await snapshot(), before, 'provisioned accounts must not change');
    await db.floorPlans.upsertFloorPlan(orgA.id, '1', { filename: 'floor-a.png', storageUrl: 'a/1.png' });
    await db.floorPlans.upsertFloorPlan(orgA.id, '2', { filename: 'floor-a2.png', storageUrl: 'a/2.png' });
    await db.floorPlans.upsertFloorPlan(orgB.id, '1', { filename: 'floor-b.png', storageUrl: 'b/1.png' });
    const aPlan = (await request('/floors/1', users[0])).body;
    const bPlan = (await request('/floors/1', users[2])).body;
    const rooms = [{ name: 'Lecture Theatre 201', left: 0.1, top: 0.2, right: 0.4, bottom: 0.5 }];
    const route = '/floors/1/rooms';
    const data = { version: aPlan.updatedAt, roomRegions: rooms, organizationId: orgB.id };
    assert.equal((await request(route, users[0], 'PUT', {
      ...data, roomRegions: [...rooms, { ...rooms[0], name: 'Overlapping' }],
    })).status, 400);
    assert.equal((await request(route, users[3], 'PUT', data)).status, 403);
    assert.ok((await request('/floors', users[3])).body.every((floor) => !floor.canEditRooms));
    const saved = await request(route, users[0], 'PUT', data);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.organizationId, orgA.id);
    assert.deepEqual((await request('/floors', users[1])).body.map((f) => f.roomRegions), [rooms, []]);
    assert.deepEqual((await request('/floors/1', users[2])).body, bPlan);
    assert.equal((await request(route, users[0], 'PUT', data)).status, 409);
    await db.floorPlans.upsertFloorPlan(orgA.id, '1', { filename: 'new-a.png', storageUrl: 'a/new.png' });
    const replaced = (await request('/floors/1', users[0])).body;
    assert.deepEqual(replaced.roomRegions, []);
    assert.equal((await request(route, users[0], 'PUT', { ...data, version: saved.body.updatedAt })).status, 409);

    let list = await request('/cases', users[0]); assert.equal(list.status, 200);
    assert.ok(list.body.some(c => c.id === legacy.rows[0].id));
    for (const user of [users[0], users[1]]) {
      const created = await request('/cases', user, 'POST', report);
      assert.equal(created.status, 201, JSON.stringify(created.body));
      for (const field of ['severity','subType','building','room','landmark','note','floor']) assert.equal(created.body[field], report[field]);
      assert.equal(created.body.assignedUserId, users[1].id);
      const loaded = await request(`/cases/${created.body.id}`, users[0]); assert.equal(loaded.status, 200);
      assert.equal(loaded.body.note, report.note);
      assert.equal((await request(`/cases/${created.body.id}`, users[2])).status, 404);
      const events = await db.cases.listCaseEvents(created.body.id, orgA.id);
      assert.equal(events.length, 1); assert.equal(events[0].eventType, 'created');
    }
    list = await request('/cases', users[0]);
    await applySchema(client); // Every restart must preserve new and existing reports.
    assert.deepEqual((await request('/cases', users[0])).body, list.body);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual((await request('/cases', users[2])).body, []);
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await pg.close();
  }
});
