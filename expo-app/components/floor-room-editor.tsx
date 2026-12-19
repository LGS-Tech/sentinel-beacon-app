import IntruderMap from '@/components/intruder-map';
import { roomBounds, roomsOverlap, type MapPoint, type RoomRegion } from '@/lib/map-rooms';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

type Props = {
  floorPlan: React.ComponentProps<typeof IntruderMap>['floorPlan'];
  floorLabel: string;
  initialRooms: RoomRegion[];
  onClose: () => void;
  onSave: (rooms: RoomRegion[]) => Promise<void>;
};

export default function FloorRoomEditor({ floorPlan, floorLabel, initialRooms, onClose, onSave }: Props) {
  const [rooms, setRooms] = useState(initialRooms);
  const [first, setFirst] = useState<MapPoint | null>(null);
  const [second, setSecond] = useState<MapPoint | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const draft = first && second ? roomBounds(first, second) : null;

  function pick(point: MapPoint) {
    setError('');
    if (!first || second) {
      setFirst(point);
      setSecond(null);
    } else {
      setSecond(point);
    }
  }

  function addRoom() {
    if (!draft || !name.trim() || draft.left === draft.right || draft.top === draft.bottom) {
      setError('Enter a room name and mark two opposite corners of the room.');
      return;
    }
    if (rooms.length >= 200) {
      setError('A floor can have up to 200 labelled areas.');
      return;
    }
    if (rooms.some((r) => roomsOverlap(r, draft))) {
      setError('This area overlaps another room. Choose corners inside the room boundaries.');
      return;
    }
    setRooms([...rooms, { ...draft, name: name.trim() }]);
    setFirst(null);
    setSecond(null);
    setName('');
    setError('');
  }

  async function save() {
    setSaving(true);
    setError('');
    try {
      await onSave(rooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the rooms.');
      setSaving(false);
    }
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={saving ? undefined : onClose}>
      <View style={styles.overlay}>
        <View style={styles.panel}>
          <Text accessibilityRole="header" style={styles.title}>Label rooms · {floorLabel}</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.help}>Tap two opposite corners inside a room, give it a name, then select Add room. For irregular rooms, use multiple areas with the same name.</Text>
            <View style={styles.map}>
              <IntruderMap
                floorPlan={floorPlan}
                updateMode={!saving}
                showMarker={first !== null && !second}
                selectedCoords={first ?? { x: 0, y: 0 }}
                onMapPress={pick}
                overlay={[...rooms, ...(draft ? [draft] : [])].map((room, i) => (
                  <View key={i} style={[
                    styles.region,
                    {
                      left: `${room.left * 100}%`,
                      top: `${room.top * 100}%`,
                      width: `${(room.right - room.left) * 100}%`,
                      height: `${(room.bottom - room.top) * 100}%`,
                      borderColor: i < rooms.length ? '#2563EB' : '#16A34A',
                    },
                  ]} />
                ))}
              />
            </View>
            <Text style={styles.help}>{!first ? 'Tap the first corner' : !second ? 'Tap the opposite corner' : 'Area selected'}</Text>
            <View style={styles.row}>
              <TextInput accessibilityLabel="Room name" style={styles.input} value={name} onChangeText={setName} maxLength={100} editable={!saving} placeholder="Room name" />
              <Pressable accessibilityRole="button" style={styles.action} onPress={addRoom} disabled={saving}><Text>Add room</Text></Pressable>
            </View>
            {rooms.map((room, i) => (
              <View key={i} style={styles.row}>
                <Text style={styles.roomName}>{room.name}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${room.name}`} disabled={saving}
                  style={styles.action} onPress={() => setRooms(rooms.filter((_, j) => i !== j))}>
                  <Text>Remove</Text>
                </Pressable>
              </View>
            ))}
            {error !== '' && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          </ScrollView>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" style={styles.action} onPress={onClose} disabled={saving}><Text>Cancel</Text></Pressable>
            <Pressable accessibilityRole="button" style={[styles.action, styles.primary]} onPress={save}
              disabled={saving || rooms === initialRooms}><Text style={styles.primaryText}>{saving ? 'Saving…' : 'Save room labels'}</Text></Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#0009', justifyContent: 'center', alignItems: 'center', padding: 12 },
  panel: { width: '100%', maxWidth: 900, maxHeight: '92%', padding: 16, borderRadius: 16, backgroundColor: '#fff', gap: 10 },
  title: { fontSize: 20, fontWeight: '700' },
  help: { color: '#374151', marginVertical: 6 },
  map: { height: 290, borderRadius: 8, backgroundColor: '#E5E7EB', overflow: 'hidden' },
  region: { position: 'absolute', borderWidth: 3, backgroundColor: '#60A5FA40' },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', marginVertical: 4 },
  input: { flex: 1, minWidth: 0, borderWidth: 1, borderColor: '#9CA3AF', padding: 8, borderRadius: 8 },
  action: { padding: 10, borderRadius: 8, backgroundColor: '#E5E7EB' },
  primary: { backgroundColor: '#1D4ED8' },
  primaryText: { color: '#fff', fontWeight: '600' },
  roomName: { flex: 1 },
  error: { color: '#B91C1C', marginVertical: 4 },
});
