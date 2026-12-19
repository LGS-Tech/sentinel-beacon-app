//dashboard - specialised prompts to be added for each case type
//the continue button needs to be inactivated until prompts have been selecteed
import React, { useCallback, useEffect, useRef, useState } from 'react';
// Floor plans are saved to the API on upload and restored after reload.


import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';

import { showAlert } from '@/lib/alert';
import {
  AppState,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import ChatSheet from '@/components/chat';

import DashboardMap from '@/components/dashboard-map';
import FloorRoomEditor from '@/components/floor-room-editor';

import IntruderMap from '@/components/intruder-map';

import ReportIncidentFlow from '@/components/report-incident/ReportIncidentFlow';
import { ReportData, submitReport } from '@/components/report-incident/submitReport';

import { uploadCaseAttachment } from '@/lib/db';

import LiveFeedSheet, {
  addFeedItem,
  clearFeed,
  getAllFeedItems,
} from '@/components/live-feed';



import CaseClosedSheet from '@/components/close-sheet';
import PoliceConfirmation from '@/components/police-confirmation';
import BottomSheet from '@/components/sheet';

//import { db } from "@/lib/db"

import SubTypePicker from '@/components/report-incident/SubTypePicker';
import { getAuthToken } from '@/lib/api';
import {
  createCase,
  fetchFloorPlanBlob,
  getCases,
  listFloorPlans,
  saveFloorPlanRooms,
  type FloorPlan,
  updateCase,
  uploadFloorPlan,
} from '@/lib/db';
import {
  caseMatchesFloor,
  DEFAULT_FLOOR_ID,
  FLOORS,
  getFloorById,
  isFloorId,
  normalizeFloorId,
  type FloorId,
} from '@/lib/floors';
import { roomAtPoint } from '@/lib/map-rooms';
import { PickedVaultFile } from '@/lib/pickVaultFile';

//const db = SQLite.openDatabaseSync("app.db")

function floorPlanImageUri(blob: Blob): Promise<string> {
  if (Platform.OS === 'web') return Promise.resolve(URL.createObjectURL(blob));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string'
      ? resolve(reader.result)
      : reject(new Error('Could not open the floor plan.'));
    reader.onerror = () => reject(new Error('Could not open the floor plan.'));
    reader.readAsDataURL(blob);
  });
}

const logo = require('../../assets/images/LGS-logo.png');

const defaultCoords = {
  x: 0.52,
  y: 0.79,
};



const  caseQuestions: Record<
  string,
  {
    question: string;
    type: 'text' | 'yesno';
  }[]
> = {
  Fire: [
    {
      question: 'Has everyone present been evacuated?',
      type: 'yesno',
    },
    {
      question: 'Have the fire department been contacted?',
      type: 'yesno',
    },
  ],
  Intruder: [
    {
      question: 'Describe the intruder',
      type: 'text',
    },
    {
      question: 'Are they carrying out anti-social behaviour?',
      type: 'yesno',
    },
    {
      question: 'Have the police been contacted?',
      type: 'yesno',
    },
  ],

  Injury: [
    {
      question: 'Describe the injury',
      type: 'text',
    },
    {
      question: 'Have the emergency services been contacted?',
      type: 'yesno',
    },
    {
      question: 'What medical assistance has been provided?',
      type: 'text',
    },
  ],

  Maintenance: [
    {
      question: 'Describe the maintenance issue',
      type: 'text',
    },
    {
      question: 'Does it pose a danger to anyone?',
      type: 'yesno' ,
    },
    {
      question: 'Have the maintenance team been contacted?',
      type: 'yesno',
    },
  ],
};


export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;

  const [caseActive, setCaseActive] = useState(false);

  const [incidentType, setIncidentType] = useState('Intruder');

  const [showReportFlow, setShowReportFlow] = useState(false);

  const [showSubType, setShowSubType] = useState(false);

  const [selectedSubType, setSelectedSubType] = useState('');

  const [showSituationModal,setShowSituationModal] = useState(false);

  const [locationConfirmed, setLocationConfirmed] = useState(false);

  const [showCaseClosed, setShowCaseClosed] = useState(false);

  const [intruderLocation, setIntruderLocation] = useState('');

  const [movementStatus] = useState('Stationary');

  const [serviceStatus, setServiceStatus] = useState('Not notified');

  const [confirmedCoords, setConfirmedCoords] = useState(defaultCoords);

  const [updatingLocation, setUpdatingLocation] = useState(false);

  const [selectedCoords, setSelectedCoords] = useState<{
    x: number;
    y: number;
  } | null>(null);

  const [showLabelModal, setShowLabelModal] = useState(false);

  const [locationInput, setLocationInput] = useState('');

  const [chatVisible, setChatVisible] = useState(false);

  const [feedVisible, setFeedVisible] = useState(false);

  const [policeModalVisible, setPoliceModalVisible] = useState(false);

  const [actionsOpen, setActionsOpen] = useState(false);

  const [mapRefreshKey, setMapRefreshKey] = useState(0);

  const [showQuestionModal, setShowQuestionModal] = useState(false);

  const [selectedCaseType, setSelectedCaseType] = useState('');

  const [questionAnswers, setQuestionAnswers] = useState<string[]>(['', '']);
  const [currentVaultCaseId, setCurrentVaultCaseId] = useState<number | null>(
    null,
  );

  const [showMap, setShowMap] = useState(false);

  const [openCases, setOpenCases] = useState<any[]>([]);
  const [showDashboard, setShowDashboard] = useState(false);

  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [selectedMapCase, setSelectedMapCase] = useState<any | null>(null);

  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [selectedMaintenanceType, setSelectedMaintenanceType] = useState('');
  const [showFireModal, setShowFireModal] = useState(false);
  const [selectedFireType, setSelectedFireType] = useState('');
  const [showIntruderModal, setShowIntruderModal] = useState(false);
  const [selectedIntruderType, setSelectedIntruderType] = useState('');
  const [showInjuryModal, setShowInjuryModal] = useState(false);
  const [selectedInjuryType, setSelectedInjuryType] = useState('');
  const [selectedFloor, setSelectedFloor] =
    useState<FloorId>(DEFAULT_FLOOR_ID);
  const [caseFloor, setCaseFloor] = useState<FloorId>(DEFAULT_FLOOR_ID);
  // Saved floor-plan object URLs, keyed by floor. Restored from the API on load.
  const [uploadedFloorPlans, setUploadedFloorPlans] = useState<
    Partial<Record<FloorId, { uri: string; plan: FloorPlan }>>
  >({});
  const [floorPlansReady, setFloorPlansReady] = useState(false);
  const floorPlanObjectUrls = useRef<string[]>([]);
  const uploadedFloorPlan = uploadedFloorPlans[selectedFloor] ?? null;
  const [roomEditor, setRoomEditor] = useState<{ floor: FloorId; uri: string; plan: FloorPlan } | null>(null);
  const getFloorRooms = (floor: FloorId) => uploadedFloorPlans[floor]?.plan.roomRegions ?? [];

  const questionsComplete = (caseQuestions[selectedCaseType] || []).every(
    (question, index) => questionAnswers[index]?.trim().length > 0
  );    

  const inFlightCases = useRef<Promise<void> | null>(null);

  function getFloorPlan(floorId: FloorId) {
    const uploaded = uploadedFloorPlans[floorId];
    return uploaded ? { uri: uploaded.uri } : getFloorById(floorId).image;
  }

  const activeFloorPlan = getFloorPlan(selectedFloor);
  const floorCases = openCases.filter((c) =>
    caseMatchesFloor(c, selectedFloor),
  );

  function handleFloorChange(floorId: FloorId) {
    setSelectedFloor(floorId);
    setSelectedMapCase((prev: any) =>
      prev && caseMatchesFloor(prev, floorId) ? prev : null,
    );
    if (updatingLocation) {
      setSelectedCoords(null);
    }
    setMapRefreshKey((prev) => prev + 1);
  }



  async function saveLocation(x: number, y: number, label: string) {
    const newCase = await createCase({
      title: `${incidentType} Case`,

      createdAt: Date.now(),

      lastUpdatedAt: Date.now(),

      status: 'ACTIVE',

      locationX: x,

      locationY: y,

      locationLabel: label,

      floor: selectedFloor,

      feed: '',

      chat: '',
    });

    setCaseFloor(selectedFloor);
    setCurrentVaultCaseId(newCase._id ?? newCase.id);

    await loadOpenCases();
  }
  function updateServiceStatusFromAnswer(question: string, answer: string) {
    const isEmergencyQuestion =
      question.includes('emergency services') ||
      question.includes('fire department') ||
      question.includes('police');

    const isMaintenanceQuestion = question.includes('maintenance team');

    if (!isEmergencyQuestion && !isMaintenanceQuestion) {
      return;
    }

    if (isMaintenanceQuestion) {
      setServiceStatus(answer === 'Yes' ? 'Notified' : 'Not notified');

      return;
    }

    setServiceStatus(answer === 'Yes' ? 'Notified' : 'Not notified');
  }

  useEffect(() => {
    if (!caseActive ) {
      loadOpenCases();
    }
  }, [caseActive]);

  useEffect(() => {
    let cancelled = false;

    async function loadSavedFloorPlans() {
      const objectUrls: string[] = [];
      try {
        if (!(await getAuthToken())) {
          return;
        }

        const plans = await listFloorPlans();
        if (cancelled) return;

        const next: typeof uploadedFloorPlans = {};
        for (const plan of plans) {
          if (!isFloorId(plan.floor)) continue;
          try {
            const blob = await fetchFloorPlanBlob(plan.floor, plan.updatedAt ?? undefined);
            if (cancelled) return;
            const uri = await floorPlanImageUri(blob);
            if (Platform.OS === 'web') objectUrls.push(uri);
            if (cancelled) return;
            next[plan.floor] = { uri, plan };
          } catch (error) {
            console.warn('Could not load floor ' + plan.floor, error);
          }
        }

        if (cancelled) return;
        floorPlanObjectUrls.current = objectUrls;
        setUploadedFloorPlans(next);
      } catch (error) {
        console.warn(
          'loadSavedFloorPlans failed:',
          error instanceof Error ? error.message : error,
        );
      } finally {
        if (cancelled) objectUrls.forEach((uri) => URL.revokeObjectURL(uri));
        if (!cancelled) {
          setFloorPlansReady(true);
        }
      }
    }

    loadSavedFloorPlans();

    return () => {
      cancelled = true;
      floorPlanObjectUrls.current.forEach((uri) => {
        URL.revokeObjectURL(uri);
      });
      floorPlanObjectUrls.current = [];
    };
  }, []);

  // poll only while this tab is focused, the app is in the foreground and the user is signed in
  useFocusEffect(
    useCallback(() => {
      if (caseActive) {
        return;
      }

      const tick = async () => {
        if (AppState.currentState !== 'active') {
          return;
        }

        if (!(await getAuthToken())) {
          return ;
        }

        loadOpenCases();
      };

      tick();

      const interval = setInterval(tick, 5000);

      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          tick();
        }
      });

      return () => {
        clearInterval(interval);
        subscription.remove();
      };
    }, [caseActive]),
  );



  function getSelectedIncidentSubtype() {
  if (selectedCaseType === 'Fire') {
    return selectedFireType;
  }

  if (selectedCaseType === 'Intruder') {
    return selectedIntruderType;
  }

  if (selectedCaseType === 'Injury') {
    return selectedInjuryType;
  }

  if (selectedCaseType === 'Maintenance') {
    return selectedMaintenanceType;
  }

  return '';
}



  async function openCase(type: string) {
    setCurrentVaultCaseId(null);

    clearFeed();

    setIncidentType(type);

    setCaseActive(true);

    setUpdatingLocation(true);
    setLocationConfirmed(false);
    setSelectedCoords(null);
    setIntruderLocation('');
    setShowDashboard(false);

    addFeedItem(`Mr C Wallace started a new ${type.toLowerCase()} case`);

    loadOpenCases();

    const answers = questionAnswers.filter(
      (answer) => answer.trim().length > 0,
    );

    answers.forEach((answer, index) => {
      const question = caseQuestions[type][index].question;

      addFeedItem(`${question}: ${answer}`);

      loadOpenCases();
    });

    const descriptionIndex = (caseQuestions[type] || []).findIndex(
      (item) => item.type === 'text',
    );
    const description =
      descriptionIndex >= 0
        ? (questionAnswers[descriptionIndex] || '').trim()
        : '';




    
    const subtype = getSelectedIncidentSubtype();
    const caseTitle = subtype
      ? `${type} — ${subtype}`
      : `${type} Case`;    
    const newCase = await createCase({
      title: caseTitle,

      description: description || undefined,

      createdAt: Date.now(),

      lastUpdatedAt: Date.now(),

      status: 'ACTIVE',

      locationX: defaultCoords.x,

      locationY: defaultCoords.y,

      locationLabel: '',

      floor: selectedFloor,

      chat: '',

      feed: '',
    });

    setCaseFloor(selectedFloor);
    setCurrentVaultCaseId(newCase._id ?? newCase.id);

    await loadOpenCases();
  }

  function openExistingCase(caseData: any) {
    setCurrentVaultCaseId(caseData._id ?? caseData.id);

    setCaseActive(true);

    setShowDashboard(false);

    setLocationConfirmed(true);

    setUpdatingLocation(false);
    clearFeed();

    if (caseData.feed) {
      caseData.feed
        .split('\n')
        .filter(Boolean)
        .forEach((line: string) => {
          const message = line.replace(/^\[[^\]]+\]\s*/, '');

          addFeedItem(message);
        });
    }

    setIncidentType(caseData.title.split(' Case')[0]);

    setIntruderLocation(
      caseData.locationLabel || caseData.title.split(' in ')[1] || '',
    );

    setSelectedFloor(normalizeFloorId(caseData.floor));
    setCaseFloor(normalizeFloorId(caseData.floor));

    setConfirmedCoords({
      x: Number(caseData.locationX ?? defaultCoords.x),
      y: Number(caseData.locationY ?? defaultCoords.y),
    });

    console.log('CASE OPENED');
    console.log('locationX:', caseData.locationX);
    console.log('locationY:', caseData.locationY);
    console.log('floor:', caseData.floor);
  }

  async function handleCloseCase() {
    showAlert('Close Case', 'Are you sure you want to close this case?', [
      {
        text: 'Cancel',
        style: 'cancel',
      },

      {
        text: 'Yes',
        style: 'destructive',

        onPress: async () => {
          //backend now handles feed items directly, no longer need to update db from live-feed.tsx
          const feedItems = getAllFeedItems();

          const feedHistory = feedItems
            .map((item) => {
              return `[${new Date(
                item.createdAt,
              ).toLocaleTimeString()}] ${item.message}`;
            })
            .join('\n');

          if (currentVaultCaseId) {
            try {
              await updateCase(
                currentVaultCaseId.toString(),

                {
                  status: 'CLOSED',
                  feed: feedHistory,
                  lastUpdatedAt: Date.now(),
                },
              );
            } catch (e) {
              showAlert(
                'Could not close case',
                e instanceof Error ? e.message : 'Please try again.',
              );
              return;
            }
          }

          setCaseActive(false);
          setCurrentVaultCaseId(null);

          setLocationConfirmed(false);

          setUpdatingLocation(false);

          setSelectedCoords(null);

          setIntruderLocation('');

          setLocationInput('');

          addFeedItem('Mr C Wallace closed the case');

          updateVaultCaseData();
          loadOpenCases();

          setShowCaseClosed(true);
        },
      },
    ]);
  }

  async function handleFloorPlanUpload() {
    const floorId = selectedFloor;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
      });

      if (result.canceled || !result.assets?.[0]?.uri) {
        return;
      }

      const asset = result.assets[0];

      const response = await fetch(asset.uri);
      const blob = await response.blob();
      const mimeType = asset.mimeType || blob.type || 'image/png';
      const name =
        asset.fileName ||
        `floor-${floorId}.${mimeType === 'image/jpeg' ? 'jpg' : 'png'}`;
      const plan = await uploadFloorPlan(floorId, {
        name,
        mimeType,
        blob,
        uri: asset.uri,
      });
      setUploadedFloorPlans((prev) => ({ ...prev, [floorId]: { uri: asset.uri, plan } }));
    } catch (error) {
      showAlert(
        'Unable to upload floor plan',
        error instanceof Error ? error.message : 'Please try again.',
      );
    }
  }

  function handleStartCase() {
    if (!uploadedFloorPlan) return;
    setShowSituationModal(true);
  }

  async function handleSubmitReport( data: Omit<ReportData, 'category' | 'subType' | 'x' | 'y'> & { coords: { x: number; y: number } | null; files: PickedVaultFile[] }
) {
      const newCase = await submitReport({
        ...data,
        category: selectedCaseType,
        subType: selectedSubType,
        x: data.coords?.x ?? defaultCoords.x,
        y: data.coords?.y ?? defaultCoords.y,
      });

      setCaseFloor(data.location.floor as FloorId);
      setCurrentVaultCaseId(newCase._id ?? newCase.id);
        const newCaseId = String(newCase._id ?? newCase.id);
        for (const file of data.files) {
          try {
            await uploadCaseAttachment(newCaseId, file);
          } catch (e) {
            console.error('Attachment upload failed', file.name, e);
          }
        }
      await loadOpenCases();
    }

  function loadOpenCases() {
    if (!inFlightCases.current) {
      inFlightCases.current = fetchOpenCases().finally(() => {
        inFlightCases.current = null;
      });
    }

    return inFlightCases.current;
  }

  async function fetchOpenCases() {
    try {
      const rows = await getCases();

      setOpenCases(rows.filter((c: any) => c.status === 'ACTIVE'));
    } catch (error) {
      console.warn(
        'loadOpenCases failed:',
        error instanceof Error ? error.message : error,
      );
    }
  }

  async function updateVaultCaseData() {
    if (!currentVaultCaseId) {
      return;
    }

    const feedItems = getAllFeedItems();

    const feedHistory = feedItems
      .map(
        (item) =>
          `[${new Date(item.createdAt).toLocaleTimeString()}] ${item.message}`,
      )
      .join('\n');

    await updateCase(
      currentVaultCaseId.toString(),

      {
        feed: feedHistory,
        lastUpdatedAt: Date.now(),
      },
    );
  }

  function formatDate(timestamp: number) {
    const date = new Date(timestamp);

    const today = new Date();

    const yesterday = new Date();

    yesterday.setDate(yesterday.getDate() - 1);

    const time = date.toLocaleTimeString('en-GB', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });

    const sameDay = date.toDateString() === today.toDateString();

    const sameYesterday = date.toDateString() === yesterday.toDateString();

    if (sameDay) {
      return `Today, ${time}`;
    }

    if (sameYesterday) {
      return `Yesterday, ${time}`;
    }

    return `${date.toLocaleDateString('en-GB')}, ${time}`;
  }

  function getServicesLabel() {
    return incidentType === 'Maintenance'
      ? 'Maintenance Services'
      : 'Emergency Services';
  }



  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Image source={logo} style={styles.logo} resizeMode="contain" />
      </View>

      {caseActive && !showDashboard && (
        <View style={styles.statusBar}>
          <View style={styles.statusDot} />
          <View style={styles.statusBody}>
            <Text style={styles.statusLabel}>ACTIVE INCIDENT</Text>
            <Text style={styles.statusTitle} numberOfLines={1}>
              {locationConfirmed
                ? incidentType === 'Intruder' || incidentType === 'Missing'
                  ? `${incidentType} — last seen in ${intruderLocation}`
                  : `${incidentType} — ${intruderLocation}`
                : incidentType}
            </Text>
          </View>
          <View
            style={[
              styles.serviceBadge,
              serviceStatus !== 'Not notified' && styles.serviceBadgeActive,
            ]}
          >
            <Text style={styles.serviceBadgeLabel}>{getServicesLabel()}</Text>
            <Text style={styles.serviceBadgeStatus}>{serviceStatus}</Text>
          </View>
        </View>
      )}

      <View style={styles.content}>
        {!caseActive && (
          <View style={[{ flex: 1 }, isDesktop && styles.desktopRow]}>
            <View style={[{ flex: 1 }, isDesktop && { flex: 3 }]}>
              <View style={styles.dashboardMapWrap}>
                <DashboardMap
                  cases={floorCases}
                  selectedCase={selectedMapCase}
                  floorPlan={activeFloorPlan}
                  selectedFloor={selectedFloor}
                  onFloorChange={handleFloorChange}
                  onEditRooms={uploadedFloorPlan?.plan.canEditRooms
                    ? () => setRoomEditor({ floor: selectedFloor, ...uploadedFloorPlan })
                    : undefined}
                  onMarkerPress={setSelectedMapCase}
                  onView={openExistingCase}
                />
                {!uploadedFloorPlan && (
                  <View
                    pointerEvents="none"
                    style={styles.floorPlanDimmer}
                  />
                )}
                {floorPlansReady && !uploadedFloorPlan && (
                  <View style={styles.floorPlanUploadOverlay}>
                      <Text style={styles.floorPlanUploadTitle}>
                        Upload your floor plan
                      </Text>
                      <Text style={styles.floorPlanUploadDescription}>
                        The map is dimmed until you upload a clear floor plan.
                      </Text>
                      <Pressable
                        style={styles.floorPlanUploadButton}
                        onPress={handleFloorPlanUpload}
                      >
                        <Text style={styles.floorPlanUploadButtonText}>
                          Choose image
                        </Text>
                      </Pressable>
                      <Text style={styles.floorPlanQuality}>
                        For best results, use a straight, high-resolution PNG or
                        JPG with the whole floor visible, readable room labels,
                        clear walls and corridors, and minimal blur or glare.
                        Avoid screenshots with toolbars or cropped edges.
                      </Text>
                    </View>
                )}
              </View>
            </View>

            {!isDesktop && (
              <Pressable
                style={[
                  styles.floatingStartCase,
                  !uploadedFloorPlan && styles.startCaseDisabled,
                ]}
                disabled={!uploadedFloorPlan}
                onPress={handleStartCase}
              >
                <Text style={styles.floatingStartText}>Start Case</Text>
              </Pressable>
            )}

            {selectedMapCase ? (
              <View
                style={[
                  styles.bottomSheet,
                  isDesktop && styles.desktopSidePanel,
                ]}
              >
                <Text style={styles.sheetHeading}>{selectedMapCase.title}</Text>

                <Text style={styles.sheetSubHeading}>
                  Created: {formatDate(selectedMapCase.createdAt)}
                </Text>

                <Text style={styles.sheetSubHeading}>
                  Updated: {formatDate(selectedMapCase.lastUpdatedAt)}
                </Text>

                <Text style={styles.sheetSubHeading}>
                  Floor: {getFloorById(selectedMapCase.floor).label}
                  {selectedMapCase.locationLabel
                    ? ` · ${selectedMapCase.locationLabel}`
                    : ''}
                </Text>

                <Pressable
                  style={styles.viewButton}
                  onPress={() => openExistingCase(selectedMapCase)}
                >
                  <Text style={styles.buttonText}>View</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                style={[
                  styles.bottomSheet,
                  isDesktop && styles.desktopSidePanel,
                  !isDesktop && sheetExpanded && styles.bottomSheetExpanded,
                ]}
                onPress={() => !isDesktop && setSheetExpanded(!sheetExpanded)}
              >
                {!isDesktop && (
                  <View style={styles.sheetHandle}>
                    <View style={styles.handleBar} />
                  </View>
                )}

                <Text style={styles.sheetHeading}>Home</Text>

                <ScrollView>
                  <Pressable
                    style={{
                      backgroundColor: uploadedFloorPlan ? '#2563EB' : '#9CA3AF',
                      opacity: uploadedFloorPlan ? 1 : 0.65,
                      marginTop: 18,
                      marginBottom: 20,
                      borderRadius: 12,
                      paddingVertical: 15,
                      alignItems: 'center',
                    }}
                    disabled={!uploadedFloorPlan}
                    onPress={handleStartCase}
                  >
                    <Text
                      style={{
                        color: '#FFF',
                        fontWeight: '700',
                        fontSize: 17,
                      }}
                    >
                      Start Case
                    </Text>
                  </Pressable>

                  {openCases.map((item) => (
                    <Pressable
                      key={item.id}
                      style={styles.caseCard}
                      onPress={() => openExistingCase(item)}
                    >
                      <Text style={styles.caseTitleCard}>{item.title}</Text>

                      <Text style={styles.caseDateCard}>
                        {getFloorById(item.floor).label}
                        {item.locationLabel ? ` · ${item.locationLabel}` : ''}
                        {' · '}
                        Updated {formatDate(item.lastUpdatedAt)}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </Pressable>
            )}
          </View>
        )}

        {caseActive && (
          <>
            <View
              style={[styles.mapContainer, isDesktop && styles.desktopCaseRow]}
            >
              <View style={[{ flex: 1 }, isDesktop && { flex: 3 }]}>
                <View style={{ flex: 1 }}>
                  <IntruderMap
                    key={`${mapRefreshKey}-${selectedFloor}`}
                    floorPlan={activeFloorPlan}
                    updateMode={updatingLocation}
                    selectedCoords={selectedCoords || confirmedCoords}
                    showMarker={
                      updatingLocation
                        ? selectedCoords !== null
                        : locationConfirmed && selectedFloor === caseFloor
                    }
                    onMapPress={(coords) => {
                      if (updatingLocation && uploadedFloorPlan) {
                        setSelectedCoords(coords);
                        setLocationInput(roomAtPoint(getFloorRooms(selectedFloor), coords));
                      }
                    }}
                  />

                  <View style={styles.caseFloorSelector}>
                    <Text style={styles.caseFloorTitle}>Floor</Text>
                    <View style={styles.caseFloorRow}>
                      {FLOORS.map((floor) => {
                        const active = selectedFloor === floor.id;
                        return (
                          <Pressable
                            key={floor.id}
                            onPress={() => handleFloorChange(floor.id)}
                            style={[
                              styles.caseFloorChip,
                              active && styles.caseFloorChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.caseFloorChipText,
                                active && styles.caseFloorChipTextActive,
                              ]}
                            >
                              {floor.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </View>
              </View>

              {/* Desktop: case actions sidebar */}
              {isDesktop && !updatingLocation && (
                <View style={styles.desktopActionsPanel}>
                  <Text style={styles.deskPanelTitle}>Case Actions</Text>

                  <Pressable
                    style={[styles.deskPanelBtn, styles.deskBtnBlue]}
                    onPress={() => setFeedVisible(true)}
                  >
                    <Text style={styles.deskBtnText}>Live Feed</Text>
                  </Pressable>

                  <Pressable
                    style={[styles.deskPanelBtn, styles.deskBtnRed]}
                    onPress={() => setPoliceModalVisible(true)}
                  >
                    <Text style={styles.deskBtnText}>{getServicesLabel()}</Text>
                  </Pressable>

                  <Pressable
                    style={[styles.deskPanelBtn, styles.deskBtnGray]}
                    onPress={() => {
                      setUpdatingLocation(true);
                      setSelectedCoords(null);
                    }}
                  >
                    <Text style={styles.deskBtnTextDark}>Update Location</Text>
                  </Pressable>

                  <View style={styles.deskDivider} />

                  <View style={styles.caseBottomRow}>
                    <Pressable
                      style={[
                        styles.deskPanelBtn,
                        styles.deskBtnGray,
                        { flex: 1 },
                      ]}
                      onPress={() => {
                        setCaseActive(false);
                        setSelectedMapCase(null);
                        loadOpenCases();
                      }}
                    >
                      <Text style={styles.deskBtnTextDark}>Home</Text>
                    </Pressable>

                    <Pressable
                      style={[
                        styles.deskPanelBtn,
                        styles.deskBtnRed,
                        { flex: 1 },
                      ]}
                      onPress={handleCloseCase}
                    >
                      <Text style={styles.deskBtnText}>Close</Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {/* Desktop: location update sidebar */}
              {isDesktop && updatingLocation && (
                <View style={styles.desktopActionsPanel}>
                  <Text style={styles.deskPanelTitle}>Set Location</Text>
                  <Text style={styles.deskPanelHint}>
                    Click anywhere on the map to place the incident marker.
                  </Text>
                  <Pressable
                    style={[
                      styles.deskPanelBtn,
                      selectedCoords
                        ? styles.deskBtnGreen
                        : styles.deskBtnDisabled,
                    ]}
                    disabled={!selectedCoords}
                    onPress={() => {
                      if (selectedCoords) {
                        setShowLabelModal(true);
                      }
                    }}
                  >
                    <Text style={styles.deskBtnText}>Confirm Location</Text>
                  </Pressable>
                </View>
              )}
            </View>

            {updatingLocation && !isDesktop && (
              <Pressable
                style={[
                  styles.confirmButton,
                  {
                    backgroundColor: selectedCoords ? '#16A34A' : '#6B7280',

                    opacity: selectedCoords ? 1 : 0.4,
                  },
                ]}
                disabled={!selectedCoords}
                onPress={() => {
                  if (selectedCoords) {
                    setShowLabelModal(true);
                  }
                }}
              >
                <Text style={styles.buttonText}>Confirm Location</Text>
              </Pressable>
            )}

            {!updatingLocation && !isDesktop && (
              <View style={styles.actionsWrap}>
                <Pressable
                  style={styles.handle}
                  onPress={() => {
                    setActionsOpen(!actionsOpen);
                  }}
                >
                  <View style={styles.handleLine} />

                  <Text style={styles.handleLabel}>
                    {actionsOpen ? 'Hide Actions' : 'Show Actions'}
                  </Text>
                </Pressable>

                {actionsOpen && (
                  <View style={styles.actionsBox}>
                    <View style={styles.actionButtonsRow}>
                      <Pressable
                        style={[styles.redButton, styles.feedButton]}
                        onPress={() => setFeedVisible(true)}
                      >
                        <Text style={styles.buttonText}>Live Feed</Text>
                      </Pressable>
                    </View>

                    <Pressable
                      style={styles.redButton}
                      onPress={() => {
                        setPoliceModalVisible(true);
                      }}
                    >
                      <Text style={styles.buttonText}>
                        {getServicesLabel()}
                      </Text>
                    </Pressable>

                    <Pressable
                      style={[
                        styles.redButton,
                        {
                          backgroundColor: '#ffffff',
                          marginTop: 10,
                        },
                      ]}
                      onPress={() => {
                        setUpdatingLocation(true);

                        setSelectedCoords(null);
                      }}
                    >
                      <Text style={styles.buttonText}>Update Location</Text>
                    </Pressable>

                    <View style={styles.caseBottomRow}>
                      <Pressable
                        style={[
                          styles.caseBottomButton,
                          {
                            backgroundColor: '#ffffff',
                          },
                        ]}
                        onPress={() => {
                          setCaseActive(false);
                          setSelectedMapCase(null);
                          loadOpenCases();
                        }}
                      >
                        <Text style={styles.buttonText}>Home</Text>
                      </Pressable>

                      <Pressable
                        style={[
                          styles.caseBottomButton,
                          {
                            backgroundColor: '#ffffff',
                          },
                        ]}
                        onPress={handleCloseCase}
                      >
                        <Text style={styles.buttonText}>Close Case</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            )}
          </>
        )}
      </View>

      <BottomSheet visible={chatVisible} onClose={() => setChatVisible(false)}>
        <ChatSheet />
      </BottomSheet>

      <BottomSheet visible={feedVisible} onClose={() => setFeedVisible(false)}>
        <LiveFeedSheet />
      </BottomSheet>

      <BottomSheet
        visible={policeModalVisible}
        onClose={() => setPoliceModalVisible(false)}
      >
        <PoliceConfirmation
          serviceType={
            incidentType === 'Maintenance' ? 'Maintenance' : 'Emergency'
          }
          servicesAlreadyNotified={
            serviceStatus.includes('Notified') &&
            !serviceStatus.includes('Not notified')
          }
          onCancel={() => {
            setPoliceModalVisible(false);
          }}
          onConfirm={() => {
            setServiceStatus(
              incidentType === 'Maintenance'
                ? 'Maintenance notified'
                : 'Emergency services notified',
            );

            addFeedItem(
              incidentType === 'Maintenance'
                ? 'Maintenance services have been notified'
                : 'Emergency services have been notified',
            );

            updateVaultCaseData();
            loadOpenCases();

            setPoliceModalVisible(false);
          }}
        />
      </BottomSheet>

      <BottomSheet
        visible={showCaseClosed}
        onClose={() => setShowCaseClosed(false)}
      >
        <CaseClosedSheet
          onClose={() => {
            setShowCaseClosed(false);
          }}
        />
      </BottomSheet>

      <SubTypePicker
          visible={showSubType}
          category={selectedCaseType}
          onBack={() => {
            setShowSubType(false);
            setShowSituationModal(true);
          }}
          onContinue={(subType) => {
            setSelectedSubType(subType);
            setShowSubType(false);
            setShowReportFlow(true);
          }}
          />

          <ReportIncidentFlow
            visible={showReportFlow}
            category={selectedCaseType}
            subType={selectedSubType}
            onSubmit={handleSubmitReport}
            initialFloor={selectedFloor}
            getFloorPlan={(floor) => uploadedFloorPlans[floor] ? getFloorPlan(floor) : null}
            getFloorRooms={getFloorRooms}
            onClose={() => setShowReportFlow(false)}
          />

      {roomEditor && (
        <FloorRoomEditor
          floorPlan={{ uri: roomEditor.uri }}
          floorLabel={getFloorById(roomEditor.floor).label}
          initialRooms={roomEditor.plan.roomRegions ?? []}
          onClose={() => setRoomEditor(null)}
          onSave={async (rooms) => {
            const { floor, uri, plan } = roomEditor;
            if (plan.updatedAt == null) throw new Error('Reload the floor plan and try again.');
            const saved = await saveFloorPlanRooms(floor, plan.updatedAt, rooms);
            setUploadedFloorPlans((prev) => ({ ...prev, [floor]: { uri, plan: saved } }));
            setRoomEditor(null);
          }}
        />
      )}

      <Modal visible={showSituationModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>What describes the situation?</Text>

            <Text style={styles.modalSubtitle}>
              Choose the option that best describes your report
            </Text>

            {[
              {
                label: 'IT Support',
                icon: '💻',
              },
              {
                label: 'Facilities',
                icon: '🧹',
              },
              {
                label: 'Engineering',
                icon: '⚙️',
              },
              {
                label: 'Injury',
                icon: '🩹',
              },
            ].map((item) => (
              <Pressable
                key={item.label}
                style={styles.situationCard}
                onPress={() => {
                  setSelectedCaseType(item.label);
                  setShowSituationModal(false);
                  setShowSubType(true);
                  }}
              >
                <View style={styles.situationLeft}>
                  <Text style={styles.situationEmoji}>{item.icon}</Text>

                  <Text style={styles.situationText}>{item.label}</Text>
                </View>

                <Text style={styles.chevron}>›</Text>
              </Pressable>
            ))}

            <Pressable
              style={[
                styles.modalButton,
                {
                  backgroundColor: '#d9dbdd',
                  marginTop: 16,
                },
              ]}
              onPress={() => {
                setShowSituationModal(false);
              }}
            >
              <Text style={styles.modalButtonText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>





      <Modal visible={showMaintenanceModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>
                What type of maintenance is needed?
              </Text>

              <Text style={styles.modalSubtitle}>
                Choose the option that best describes the issue
              </Text>

              <View style={styles.maintenanceGrid}>
                {[
                  {
                    label: 'Plumbing',
                    icon: '🚰',
                  },
                  {
                    label: 'Electrical',
                    icon: '⚡',
                  },
                  {
                    label: 'Heating',
                    icon: '🌡️',
                  },
                  {
                    label: 'Structural',
                    icon: '🏗️',
            },
          ].map((item) => {
            const selected = selectedMaintenanceType === item.label;

            return (
              <Pressable
                key={item.label}
                style={[
                  styles.maintenanceOption,
                  selected && styles.maintenanceOptionSelected,
                ]}
                onPress={() => {
                  setSelectedMaintenanceType(item.label);
                }}
              >
                <Text style={styles.maintenanceIcon}>{item.icon}</Text>

                <Text
                  style={[
                    styles.maintenanceOptionText,
                    selected && styles.maintenanceOptionTextSelected,
                  ]}
                >
                  {item.label}
                </Text>

                {selected && (
                  <Text style={styles.maintenanceCheck}>✓</Text>
                )}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={[
            styles.modalButton,
            {
              backgroundColor: selectedMaintenanceType
                ? '#16A34A'
                : '#9CA3AF',
              marginTop: 18,
              opacity: selectedMaintenanceType ? 1 : 0.6,
            },
          ]}
          disabled={!selectedMaintenanceType}
          onPress={() => {
            setShowMaintenanceModal(false);
            setShowQuestionModal(true);
          }}
        >
          <Text style={styles.modalButtonText}>Continue</Text>
        </Pressable>

            <Pressable
              style={styles.backButton}
                onPress={() => {
                  setShowMaintenanceModal(false);
                  setShowSituationModal(true);
                }}
                >
                <Text style={styles.backButtonText}>Back</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>


      <Modal visible={showFireModal} transparent animationType="fade">
  <View style={styles.modalOverlay}>

    <View style={styles.modalBox}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.modalTitle}>
          What type of fire incident is this?
        </Text>

        <Text style={styles.modalSubtitle}>
          Choose the option that best describes the situation
        </Text>

        <View style={styles.specialisedGrid}>
          {[
            {
              label: 'Fire',
              icon: '🔥',
            },
            {
              label: 'Smoke',
              icon: '💨',
            },
            {
              label: 'Fire alarm',
              icon: '🚨',
            },
            {
              label: 'Burning smell',
              icon: '👃',
            },
            {
              label: 'Other',
              icon: '⚠️',
            },
          ].map((item) => {
            const selected = selectedFireType === item.label;

            return (
              <Pressable
                key={item.label}
                style={[
                  styles.specialisedOption,
                  selected && styles.fireOptionSelected,
                ]}
                onPress={() => setSelectedFireType(item.label)}
              >
                <Text style={styles.specialisedIcon}>{item.icon}</Text>

                <Text
                  style={[
                    styles.specialisedOptionText,
                    selected && styles.fireOptionTextSelected,
                  ]}
                >
                  {item.label}
                </Text>

                {selected && (
                  <Text style={styles.specialisedCheck}>✓</Text>
                )}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={[
            styles.modalButton,
            {
              backgroundColor: selectedFireType ? '#DC2626' : '#9CA3AF',
              marginTop: 18,
              opacity: selectedFireType ? 1 : 0.6,
            },
          ]}
          disabled={!selectedFireType}
          onPress={() => {
            setShowFireModal(false);
            setShowQuestionModal(true);
          }}
        >
          <Text style={styles.modalButtonText}>Continue</Text>
        </Pressable>

        <Pressable
          style={styles.backButton}
          onPress={() => {
            setShowFireModal(false);
            setShowSituationModal(true);
          }}
        >
          <Text style={styles.backButtonText}>Back</Text>
        </Pressable>
      </ScrollView>
    </View>
  </View>
</Modal>


<Modal visible={showIntruderModal} transparent animationType="fade">
  <View style={styles.modalOverlay}>
    <View style={styles.modalBox}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.modalTitle}>
          What type of security incident is this?
        </Text>

        <Text style={styles.modalSubtitle}>
          Choose the option that best describes the situation
        </Text>

        <View style={styles.specialisedGrid}>
          {[
            {
              label: 'Intruder',
              icon: '🚨',
            },
            {
              label: 'Unauthorised person',
              icon: '🚷',
            },
            {
              label: 'Suspicious behaviour',
              icon: '👀',
            },
            {
              label: 'Forced entry',
              icon: '🚪',
            },
            {
              label: 'Other',
              icon: '⚠️',
            },
          ].map((item) => {
            const selected = selectedIntruderType === item.label;

            return (
              <Pressable
                key={item.label}
                style={[
                  styles.specialisedOption,
                  selected && styles.intruderOptionSelected,
                ]}
                onPress={() => setSelectedIntruderType(item.label)}
              >
                <Text style={styles.specialisedIcon}>{item.icon}</Text>

                <Text
                  style={[
                    styles.specialisedOptionText,
                    selected && styles.intruderOptionTextSelected,
                  ]}
                >
                  {item.label}
                </Text>

                {selected && (
                  <Text style={styles.specialisedCheck}>✓</Text>
                )}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={[
            styles.modalButton,
            {
              backgroundColor: selectedIntruderType
                ? '#EA580C'
                : '#9CA3AF',
              marginTop: 18,
              opacity: selectedIntruderType ? 1 : 0.6,
            },
          ]}
          disabled={!selectedIntruderType}
          onPress={() => {
            setShowIntruderModal(false);
            setShowQuestionModal(true);
          }}
        >
          <Text style={styles.modalButtonText}>Continue</Text>
        </Pressable>

        <Pressable
          style={styles.backButton}
          onPress={() => {
            setShowIntruderModal(false);
            setShowSituationModal(true);
          }}
        >
          <Text style={styles.backButtonText}>Back</Text>
        </Pressable>
      </ScrollView>
    </View>
  </View>
</Modal>




<Modal visible={showInjuryModal} transparent animationType="fade">
  <View style={styles.modalOverlay}>
    <View style={styles.modalBox}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <Text style={styles.modalTitle}>
          What type of injury has occurred?
        </Text>

        <Text style={styles.modalSubtitle}>
          Choose the option that best describes the injury
        </Text>

        <View style={styles.specialisedGrid}>
          {[
            {
              label: 'Minor injury',
              icon: '🩹',
            },
            {
              label: 'Serious injury',
              icon: '🚑',
            },
            {
              label: 'Head injury',
              icon: '🧠',
            },
            {
              label: 'Burn',
              icon: '🔥',
            },
            {
              label: 'Medical emergency',
              icon: '🏥',
            },
            {
              label: 'Other',
              icon: '⚠️',
            },
          ].map((item) => {
            const selected = selectedInjuryType === item.label;

            return (
              <Pressable
                key={item.label}
                style={[
                  styles.specialisedOption,
                  selected && styles.injuryOptionSelected,
                ]}
                onPress={() => setSelectedInjuryType(item.label)}
              >
                <Text style={styles.specialisedIcon}>{item.icon}</Text>

                <Text
                  style={[
                    styles.specialisedOptionText,
                    selected && styles.injuryOptionTextSelected,
                  ]}
                >
                  {item.label}
                </Text>

                {selected && (
                  <Text style={styles.specialisedCheck}>✓</Text>
                )}
              </Pressable>
            );
          })}
        </View>



        <Pressable
          style={[
            styles.modalButton,
            {
              backgroundColor: selectedInjuryType
                ? '#16A34A'
                : '#9CA3AF',
              marginTop: 18,
              opacity: selectedInjuryType ? 1 : 0.6,
            },
          ]}
          disabled={!selectedInjuryType}
          onPress={() => {
            setShowInjuryModal(false);
            setShowQuestionModal(true);
          }}
        >
          <Text style={styles.modalButtonText}>Continue</Text>
        </Pressable>

        <Pressable
          style={styles.backButton}
          onPress={() => {
            setShowInjuryModal(false);
            setShowSituationModal(true);
          }}
        >
          <Text style={styles.backButtonText}>Back</Text>
        </Pressable>
      </ScrollView>
    </View>
  </View>
</Modal>















      <Modal visible={showQuestionModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>{selectedCaseType} Details</Text>

              {(caseQuestions[selectedCaseType] || []).map((item, index) => (
                <View key={item.question} style={{ marginBottom: 16 }}>
                  <Text style={styles.questionLabel}>{item.question}</Text>

                  {item.type === 'yesno' ? (
                    <View
                      style={{
                        flexDirection: 'row',
                        gap: 10,
                      }}
                    >
                      <Pressable
                        style={[
                          styles.yesNoButton,
                          questionAnswers[index] === 'Yes' && {
                            backgroundColor: '#34b864',
                          },
                        ]}
                        onPress={() => {
                          const updated = [...questionAnswers];

                          updated[index] = 'Yes';

                          setQuestionAnswers(updated);

                          updateServiceStatusFromAnswer(item.question, 'Yes');
                        }}
                      >
                        <Text style={styles.modalButtonText}>Yes</Text>
                      </Pressable>

                      <Pressable
                        style={[
                          styles.yesNoButton,
                          questionAnswers[index] === 'No' && {
                            backgroundColor: '#e13f3f',
                          },
                        ]}
                        onPress={() => {
                          const updated = [...questionAnswers];

                          updated[index] = 'No';

                          setQuestionAnswers(updated);

                          updateServiceStatusFromAnswer(item.question, 'No');
                        }}
                      >
                        <Text style={styles.modalButtonText}>No</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <TextInput
                      style={styles.input}
                      placeholder="Enter response..."
                      placeholderTextColor="#999"
                      value={questionAnswers[index] || ''}
                      onChangeText={(text) => {
                        const updated = [...questionAnswers];

                        updated[index] = text;

                        setQuestionAnswers(updated);
                      }}
                    />
                  )}
                </View>
              ))}

              <Pressable
                style={[
                  styles.modalButton,
                  {
                    backgroundColor: questionsComplete ? '#16A34A' : '#9CA3AF',
                    marginTop: 10,
                    opacity: questionsComplete ? 1 : 0.6,
                  },
                ]}
                disabled={!questionsComplete}
                onPress={() => {
                  setShowQuestionModal(false);

                  openCase(selectedCaseType);
                }}
              >
                <Text style={styles.modalButtonText}>Continue</Text>
              </Pressable>

              <Pressable
                style={styles.backButton}
                onPress={() => {
                  setShowQuestionModal(false);
                  setShowSituationModal(true);
                }}
              >
                <Text style={styles.backButtonText}>Back</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={showLabelModal} transparent animationType="fade">
        <View  style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Confirm Location</Text>

            <TextInput
              style={styles.input}
              placeholder="e.g. Corridor"
              placeholderTextColor="#999"
              value={locationInput}
              maxLength={100}
              onChangeText={setLocationInput}
            />

            <Pressable
              style={[
                styles.modalButton,
                {
                  backgroundColor: '#71d795',
                  marginTop: 15,
                },
              ]}
              onPress={async () => {
                if (!locationInput.trim() || !selectedCoords) {
                  return;
                }

                const cleanLabel = locationInput.trim();

                const coords = selectedCoords;

                setConfirmedCoords(coords);

                setLocationConfirmed(true);

                setIntruderLocation(cleanLabel);

                setCaseFloor(selectedFloor);

                if (currentVaultCaseId) {
                  await updateCase(
                    currentVaultCaseId.toString(),

                    {
                      locationX: coords.x,
                      locationY: coords.y,
                      locationLabel: cleanLabel,
                      room: cleanLabel,
                      floor: selectedFloor,
                      lastUpdatedAt: Date.now(),
                    },
                  );
                }

                addFeedItem(
                  intruderLocation
                    ? `UPDATE! ${incidentType} location is now ${cleanLabel}`
                    : `CAUTION! ${incidentType} spotted in ${cleanLabel}`,
                );

                await updateVaultCaseData();

                await loadOpenCases();

                setMapRefreshKey((prev) => prev + 1);

                setUpdatingLocation(false);

                setSelectedCoords(null);

                setLocationInput('');

                setShowLabelModal(false);
              }}
            >
              <Text style={styles.modalButtonText}>Continue</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}







const styles = StyleSheet.create({
  dashboardMapWrap: {
    flex: 1,
    position: 'relative',
  },
  floorPlanDimmer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(107, 114, 128, 0.48)',
    zIndex: 5,
  },
  floorPlanUploadOverlay: {
    position: 'absolute',
    zIndex: 6,
    alignSelf: 'center',
    top: '22%',
    width: '84%',
    maxWidth: 460,
    padding: 22,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.97)',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 8,
  },
  
  floorPlanUploadTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: '#111827',
    textAlign: 'center',
    marginBottom: 8,
  },
  floorPlanUploadDescription: {
    fontSize: 14,
    lineHeight: 20,
    color: '#4B5563',
    textAlign: 'center',
    marginBottom: 16,
  },
  floorPlanUploadButton: {
    backgroundColor: '#2563EB',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
    marginBottom: 14,
  },
  floorPlanUploadButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  floorPlanQuality: {
    fontSize: 12,
    lineHeight: 18,
    color: '#6B7280',
    textAlign: 'center',
  },
  startCaseDisabled: {
    backgroundColor: '#9CA3AF',
    opacity: 0.55,
  },
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },

  header: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    paddingHorizontal: 8,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },

  logo: {
    width: 150,
    height: 50,
    marginLeft: -25,
  },

  alertBox: {
    display: 'none' as any,
  },

  statusBar: {
    backgroundColor: '#111827',
    paddingHorizontal: 20,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 3,
    borderBottomColor: '#DC2626',
    gap: 12,
  },

  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    flexShrink: 0,
  },

  statusBody: {
    flex: 1,
  },

  statusLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#9CA3AF',
    letterSpacing: 1.5,
    marginBottom: 2,
  },

  statusTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  serviceBadge: {
    backgroundColor: '#374151',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'center',
    minWidth: 90,
  },

  serviceBadgeActive: {
    backgroundColor: '#064E3B',
  },

  serviceBadgeLabel: {
    fontSize: 9,
    color: '#9CA3AF',
    fontWeight: '700',
    letterSpacing: 0.5,
  },

  serviceBadgeStatus: {
    fontSize: 11,
    color: '#FFFFFF',
    fontWeight: '700',
    marginTop: 2,
  },

  content: {
    flex: 1,
  },

  mapContainer: {
    flex: 1,
    width: '100%',
  },

  desktopRow: {
    flexDirection: 'row',
  },

  desktopCaseRow: {
    flexDirection: 'row',
    flex: 1,
  },

  desktopSidePanel: {
    position: 'relative',
    left: undefined,
    right: undefined,
    bottom: undefined,
    width: 300,
    height: '100%' as any,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderLeftWidth: 1,
    borderLeftColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },

  desktopActionsPanel: {
    width: 240,
    backgroundColor: '#FFFFFF',
    padding: 18,
    borderLeftWidth: 1,
    borderLeftColor: '#E5E7EB',
  },

  deskPanelTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#9CA3AF',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 14,
  },

  deskPanelHint: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 18,
    marginBottom: 16,
  },
  deskPanelBtn: {
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 8,
  },

  deskBtnBlue: { backgroundColor: '#2563EB' },
  deskBtnRed: { backgroundColor: '#DC2626' },
  deskBtnGreen: { backgroundColor: '#16A34A' },
  deskBtnGray: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#D1D5DB',
  },
  deskBtnDisabled: { backgroundColor: '#D1D5DB' },

  deskBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },

  deskBtnTextDark: {
    color: '#374151',
    fontWeight: '600',
    fontSize: 14,
  },

  deskDivider: {
    height: 1,
    backgroundColor: '#E5E7EB',
    marginVertical: 12,
  },

  startButtonWrap: {
    position: 'absolute',
    bottom: 30,
    width: '100%',
    paddingHorizontal: 16,
  },

  actionsWrap: {
    position: 'absolute',
    bottom: 0,
    width: '100%',
  },

  handle: {
    backgroundColor: '#e3e3e3',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },

  handleLine: {
    width: 40,
    height: 5,
    borderRadius: 999 ,
    backgroundColor: '#6B7280',
    marginBottom: 6,
  },

  handleLabel: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '600',
  },

  actionsBox: {
    backgroundColor: '#ebeaea',
    padding: 12 ,
  },

  actionButtonsRow: {
    flexDirection: 'row',
    marginBottom:  10,
  },

  actionButton: {
    flex: 1,
    marginHorizontal: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#30497C',
    alignItems: 'center',
  },

  feedButton: {
    backgroundColor: '#ffffff',
  },

  actionButtonText: {
    color: '#000000',
    fontWeight: '600',
  },

  redButton: {
    width: '100%',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    alignItems: 'center',
  },

  viewButton: {
    width: '100%',
    marginTop: 30,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    alignItems: 'center',
  },

  confirmButton: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    width: '90%',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
  },

  buttonText: {
    color: '#000000',
    fontWeight: '700',
    fontSize: 20,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },

  modalBox: {
    width: '90%',
    maxWidth: 480,
    backgroundColor: '#F5F5F5',
    borderRadius:  28,
    padding: 24,
  },

  modalTitle: {
    color: '#000000',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 10,
  },

  questionLabel: {
    color: '#545454',
    fontSize: 14,
    marginBottom: 6,
    fontWeight: '600',
  },

  input: {
    backgroundColor: '#e2e0e0',
    color: '#000000',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#d4d4d4',
  },

  modalButton: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },

  modalButtonText: {
    color: '#000000',
    fontWeight: '600',
  },

  dashboardContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    padding: 16,
  },

  sectionTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 14,
    marginTop: 25,
  },

  emptyText: {
    color: '#6B7280',
    fontSize: 16,
  },

  caseCard: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 4,
  },

  bottomButtons: {
    position: 'absolute',
    bottom: 25,
    left: 16,
    right: 16,
    flexDirection: 'row',
    gap: 12,
  },

  actionBottomButton: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },

  mapBackBtn: {
    padding: 16,
  },

  caseDate: {
    color: '#6B7280',
    marginTop: 4,
  },

  caseTitleCard: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    marginBottom:  5 ,
  },

  caseDateCard: {
    marginTop: 4,
    fontSize: 12,
    color: '#6B7280',
  },

  caseHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  closeCaseBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },

  closeCaseBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },

  caseBottomRow: {
    flexDirection: 'row',
    marginTop: 10,
    gap: 10,
  },

  caseBottomButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },

  yesNoButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#d8d8d8',
    alignItems: 'center',
  },

  floatingStartCase: {
    position: 'absolute',

    bottom: 120,
    right: 24,

    backgroundColor: '#2563EB',

    paddingHorizontal: 22,
    paddingVertical: 14,

    borderRadius: 28,

    elevation: 8,
  },

  floatingStartText: {
    color: '#FFF',
    fontWeight: '700',
    fontSize: 16,
  },

  bottomSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 220,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -3 },
    elevation: 12,
  },

  bottomSheetExpanded: {
    height: '60%',
  },

  sheetHandle: {
    alignItems: 'center',
    marginBottom: 12,
  },

  handleBar: {
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#C8C8C8',
  },

  sheetHeading: {
    fontSize: 23,
    fontWeight: '700',
    marginBottom: 16,
    marginTop: 16,
    color: '#070707',
  },

  sheetSubHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: '#5a5959',
  },

  situationCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,

    paddingHorizontal: 18,
    paddingVertical: 18,

    marginBottom: 14,

    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',

    borderWidth: 1,
    borderColor: '#E5E7EB',
  },

  situationLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  situationEmoji: {
    fontSize: 24,
    marginRight: 14,
  },

  situationText: {
    fontSize: 17,
    fontWeight: '600',
    color: ' #111827',
  },

  chevron: {
    fontSize: 28,
    color: '#9CA3AF',
    fontWeight: '300',
  },

  modalSubtitle: {
    color: '#000000',
    fontSize: 14,
    marginTop: 6,
    marginBottom: 24,
  },

  cancelButton: {
    marginTop: 10,
    backgroundColor: '#E5E7EB',
    borderRadius: 16,
    alignItems: 'center',
    paddingVertical: 15,
  },

  cancelButtonText: {
    color: '#374151',
    fontWeight: '700',
    fontSize: 16,
  },

  backButton: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
  },

  backButtonText: {
    color: '#374151',
    fontWeight: '700',
    fontSize: 16,
  },

  maintenanceGrid: {
  flexDirection: 'row',
  flexWrap: 'wrap',
  justifyContent: 'space-between',
  gap: 12,
  marginTop: 18,
},

maintenanceOption: {
  width: '47%',
  minHeight: 125,
  backgroundColor: '#FFFFFF',
  borderWidth: 2,
  borderColor: '#E5E7EB',
  borderRadius: 16,
  padding: 14,
  alignItems: 'center',
  justifyContent: 'center',
  position: 'relative',
},

maintenanceOptionSelected: {
  backgroundColor: '#DCFCE7',
  borderColor: '#16A34A',
},

maintenanceIcon: {
  fontSize: 32,
  marginBottom:  10,
},

maintenanceOptionText: {
  color: '#1F2937',
  fontSize: 15,
  fontWeight: '700',
  textAlign: 'center',
},

maintenanceOptionTextSelected: {
  color: '#166534',
},

maintenanceCheck: {
  position: 'absolute',
  top: 8,
  right: 10,
  color: '#16A34A',
  fontSize: 18,
  fontWeight: '800',
},

specialisedGrid: {
  flexDirection: 'row',
  flexWrap: 'wrap',
  justifyContent: 'space-between',
  gap: 12,
  marginTop: 18,
},

specialisedOption: {
  width: '47%',
  minHeight: 125,
  backgroundColor: '#FFFFFF',
  borderWidth: 2,
  borderColor: '#E5E7EB',
  borderRadius: 16,
  padding: 14,
  alignItems: 'center',
  justifyContent: 'center',
  position: 'relative',
},

specialisedIcon: {
  fontSize: 32,
  marginBottom: 10,
},

specialisedOptionText: {
  color: '#1F2937',
  fontSize: 14,
  fontWeight: '700',
  textAlign: 'center',
},

specialisedCheck: {
  position: 'absolute',
  top: 8,
  right: 10,
  fontSize: 18,
  fontWeight: '800',
},

fireOptionSelected: {
  backgroundColor: '#FEE2E2',
  borderColor: '#DC2626',
},

fireOptionTextSelected: {
  color: '#991B1B',
},

intruderOptionSelected: {
  backgroundColor: '#FFEDD5',
  borderColor: '#EA580C',
},

intruderOptionTextSelected: {
  color: '#9A3412',
},

injuryOptionSelected: {
  backgroundColor: '#DCFCE7',
  borderColor: '#16A34A',
},

injuryOptionTextSelected: {
  color: '#166534',
},

  caseFloorSelector: {
    position: 'absolute',
    top: 16,
    right: 12,
    backgroundColor: 'rgba(255,255,255,0.96)',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    zIndex: 999,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },

  caseFloorTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6B7280',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },

  caseFloorRow: {
    flexDirection: 'row',
    gap: 8,
  },

  caseFloorChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },

  caseFloorChipActive: {
    backgroundColor: '#DBEAFE',
    borderColor: '#2563EB',
  },

  caseFloorChipText: {
    fontSize:13,
    fontWeight: '600',
    color: '#4B5563',
  },

  caseFloorChipTextActive: {
    color: '#1D4ED8',
  },

  





  
});
