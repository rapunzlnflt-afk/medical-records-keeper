import Dexie, { type Table } from "dexie";
import type {
  Patient, Physician, Appointment, Medication, MedicationLog,
  MedicalRecord, Vital, EmergencyContact, Pharmacy, ReminderSoundPreferences, Note,
  NoteUpdate, CareEntry, MedicalExpense, SpendingPlan,
} from "@shared/schema";

export const NOTE_CATEGORIES = [
  "Observation",
  "Symptom",
  "Injury",
  "Illness",
  "Medication reaction",
  "Behavior / mood",
  "Appetite / diet",
  "Sleep",
  "Digestion",
  "Skin",
  "Other",
] as const;

export type NoteCategory = (typeof NOTE_CATEGORIES)[number];

export function noteCategory(note: Pick<Note, "category">): NoteCategory {
  return NOTE_CATEGORIES.includes(note.category as NoteCategory)
    ? note.category as NoteCategory
    : "Observation";
}

export function noteIsFlaggedForDoctor(note: Pick<Note, "flaggedForDoctor">): boolean {
  return note.flaggedForDoctor === true;
}

class MedicalRecordsDB extends Dexie {
  patients!: Table<Patient, number>;
  physicians!: Table<Physician, number>;
  appointments!: Table<Appointment, number>;
  medications!: Table<Medication, number>;
  medicationLogs!: Table<MedicationLog, number>;
  medicalRecords!: Table<MedicalRecord, number>;
  vitals!: Table<Vital, number>;
  emergencyContacts!: Table<EmergencyContact, number>;
  pharmacies!: Table<Pharmacy, number>;
  reminderSoundPreferences!: Table<ReminderSoundPreferences, number>;
  notes!: Table<Note, number>;
  noteUpdates!: Table<NoteUpdate, number>;
  careEntries!: Table<CareEntry, number>;
  medicalExpenses!: Table<MedicalExpense, number>;
  spendingPlans!: Table<SpendingPlan, number>;

  constructor() {
    super("MedicalRecordsKeeper");
        this.version(1).stores({
      patients: "++id",
      physicians: "++id, patientId",
      appointments: "++id, patientId",
      medications: "++id, patientId",
      medicationLogs: "++id, medicationId",
      medicalRecords: "++id, patientId",
      vitals: "++id, patientId",
      emergencyContacts: "++id, patientId",
      pharmacies: "++id, patientId",
    });

    this.version(2).stores({
      patients: "++id",
      physicians: "++id, patientId",
      appointments: "++id, patientId",
      medications: "++id, patientId",
      medicationLogs: "++id, medicationId",
      medicalRecords: "++id, patientId",
      vitals: "++id, patientId",
      emergencyContacts: "++id, patientId",
      pharmacies: "++id, patientId",
      reminderSoundPreferences: "++id, patientId",
    });

    // This migration only adds the notes table. Existing stores and indexes
    // are intentionally declared exactly as they were in version 2 so local
    // records survive the IndexedDB upgrade unchanged.
    this.version(3).stores({
      patients: "++id",
      physicians: "++id, patientId",
      appointments: "++id, patientId",
      medications: "++id, patientId",
      medicationLogs: "++id, medicationId",
      medicalRecords: "++id, patientId",
      vitals: "++id, patientId",
      emergencyContacts: "++id, patientId",
      pharmacies: "++id, patientId",
      reminderSoundPreferences: "++id, patientId",
      notes: "++id, patientId, date",
    });

    // This migration only adds the noteUpdates table. Existing stores and
    // indexes intentionally match version 3 so local records remain intact.
    this.version(4).stores({
      patients: "++id",
      physicians: "++id, patientId",
      appointments: "++id, patientId",
      medications: "++id, patientId",
      medicationLogs: "++id, medicationId",
      medicalRecords: "++id, patientId",
      vitals: "++id, patientId",
      emergencyContacts: "++id, patientId",
      pharmacies: "++id, patientId",
      reminderSoundPreferences: "++id, patientId",
      notes: "++id, patientId, date",
      noteUpdates: "++id, noteId, date",
    });

    // This migration adds only the flagged-note index. Existing stores and
    // indexes intentionally match version 4 so no local data is rewritten.
    this.version(5).stores({
      patients: "++id",
      physicians: "++id, patientId",
      appointments: "++id, patientId",
      medications: "++id, patientId",
      medicationLogs: "++id, medicationId",
      medicalRecords: "++id, patientId",
      vitals: "++id, patientId",
      emergencyContacts: "++id, patientId",
      pharmacies: "++id, patientId",
      reminderSoundPreferences: "++id, patientId",
      notes: "++id, patientId, date, flaggedForDoctor",
      noteUpdates: "++id, noteId, date",
    });

    // MedRecords Care: adds only the careEntries table. Every existing store
    // and index matches version 5 so no local data is rewritten.
    this.version(6).stores({
      patients: "++id",
      physicians: "++id, patientId",
      appointments: "++id, patientId",
      medications: "++id, patientId",
      medicationLogs: "++id, medicationId",
      medicalRecords: "++id, patientId",
      vitals: "++id, patientId",
      emergencyContacts: "++id, patientId",
      pharmacies: "++id, patientId",
      reminderSoundPreferences: "++id, patientId",
      notes: "++id, patientId, date, flaggedForDoctor",
      noteUpdates: "++id, noteId, date",
      careEntries: "++id, patientId, at, [patientId+at], sourceId",
    });

    // Medical Spending: adds only the medicalExpenses and spendingPlans
    // tables. Every existing store and index matches version 6 so no local
    // data is rewritten.
    this.version(7).stores({
      patients: "++id",
      physicians: "++id, patientId",
      appointments: "++id, patientId",
      medications: "++id, patientId",
      medicationLogs: "++id, medicationId",
      medicalRecords: "++id, patientId",
      vitals: "++id, patientId",
      emergencyContacts: "++id, patientId",
      pharmacies: "++id, patientId",
      reminderSoundPreferences: "++id, patientId",
      notes: "++id, patientId, date, flaggedForDoctor",
      noteUpdates: "++id, noteId, date",
      careEntries: "++id, patientId, at, [patientId+at], sourceId",
      medicalExpenses: "++id, patientId, date",
      spendingPlans: "++id, &year",
    });
  }
}

export const db = new MedicalRecordsDB();

/** Seed a default patient if the DB is empty */
export async function ensureDefaultPatient(): Promise<void> {
  const count = await db.patients.count();
  if (count === 0) {
    await db.patients.add({ name: "My Records", relationship: "Self", dateOfBirth: null, color: "#3b82f6" });
  }
}

// ==================== CRUD helpers ====================

// --- Patients ---
export async function getPatients(): Promise<Patient[]> {
  return db.patients.toArray();
}
export async function getPatient(id: number): Promise<Patient | undefined> {
  return db.patients.get(id);
}
export async function createPatient(data: Omit<Patient, "id">): Promise<Patient> {
  const id = await db.patients.add(data as Patient);
  return { ...data, id } as Patient;
}
export async function updatePatient(id: number, data: Partial<Patient>): Promise<Patient> {
  await db.patients.update(id, data);
  return (await db.patients.get(id))!;
}
export async function deletePatient(id: number): Promise<void> {
  // Cascade delete all related data
  await db.pharmacies.where("patientId").equals(id).delete();
  await db.emergencyContacts.where("patientId").equals(id).delete();
  await db.vitals.where("patientId").equals(id).delete();
  await db.medicalRecords.where("patientId").equals(id).delete();
  const meds = await db.medications.where("patientId").equals(id).toArray();
  for (const med of meds) {
    if (med.id) await db.medicationLogs.where("medicationId").equals(med.id).delete();
  }
  await db.medications.where("patientId").equals(id).delete();
  await db.appointments.where("patientId").equals(id).delete();
  await db.physicians.where("patientId").equals(id).delete();
  const notes = await db.notes.where("patientId").equals(id).toArray();
  const noteIds = notes.flatMap((note) => note.id === undefined ? [] : [note.id]);
  if (noteIds.length > 0) {
    await db.noteUpdates.where("noteId").anyOf(noteIds).delete();
  }
  await db.notes.where("patientId").equals(id).delete();
  await db.careEntries.where("patientId").equals(id).delete();
  await db.medicalExpenses.where("patientId").equals(id).delete();
  await db.patients.delete(id);
}

// --- Physicians ---
export async function getPhysicians(patientId: number): Promise<Physician[]> {
  return db.physicians.where("patientId").equals(patientId).toArray();
}
export async function getPhysician(id: number): Promise<Physician | undefined> {
  return db.physicians.get(id);
}
export async function createPhysician(data: Omit<Physician, "id">): Promise<Physician> {
  const id = await db.physicians.add(data as Physician);
  return { ...data, id } as Physician;
}
export async function updatePhysician(id: number, data: Partial<Physician>): Promise<Physician> {
  await db.physicians.update(id, data);
  return (await db.physicians.get(id))!;
}
export async function deletePhysician(id: number): Promise<void> {
  await db.physicians.delete(id);
}

// --- Appointments ---
export async function getAppointments(patientId: number): Promise<Appointment[]> {
  const list = await db.appointments.where("patientId").equals(patientId).toArray();
  return list.sort((a, b) => b.date.localeCompare(a.date));
}
export async function getAppointment(id: number): Promise<Appointment | undefined> {
  return db.appointments.get(id);
}
export async function createAppointment(data: Omit<Appointment, "id">): Promise<Appointment> {
  const id = await db.appointments.add(data as Appointment);
  return { ...data, id } as Appointment;
}
export async function updateAppointment(id: number, data: Partial<Appointment>): Promise<Appointment> {
  await db.appointments.update(id, data);
  return (await db.appointments.get(id))!;
}
export async function deleteAppointment(id: number): Promise<void> {
  await db.appointments.delete(id);
  // Records attached to it stay; they just stop pointing at a visit that's gone.
  await db.medicalRecords.filter((r) => r.appointmentId === id).modify({ appointmentId: null });
}

// --- Medications ---
export async function getMedications(patientId: number): Promise<Medication[]> {
  return db.medications.where("patientId").equals(patientId).toArray();
}
export async function getMedication(id: number): Promise<Medication | undefined> {
  return db.medications.get(id);
}
export async function createMedication(data: Omit<Medication, "id">): Promise<Medication> {
  const id = await db.medications.add(data as Medication);
  return { ...data, id } as Medication;
}
export async function updateMedication(id: number, data: Partial<Medication>): Promise<Medication> {
  await db.medications.update(id, data);
  return (await db.medications.get(id))!;
}
export async function deleteMedication(id: number): Promise<void> {
  await db.medicationLogs.where("medicationId").equals(id).delete();
  await db.medications.delete(id);
}

// --- Medication Logs ---
export async function getMedicationLogs(medicationId?: number): Promise<MedicationLog[]> {
  if (medicationId) {
    const list = await db.medicationLogs.where("medicationId").equals(medicationId).toArray();
    return list.sort((a, b) => b.date.localeCompare(a.date));
  }
  const list = await db.medicationLogs.toArray();
  return list.sort((a, b) => b.date.localeCompare(a.date));
}
export async function createMedicationLog(data: Omit<MedicationLog, "id">): Promise<MedicationLog> {
  const id = await db.medicationLogs.add(data as MedicationLog);
  return { ...data, id } as MedicationLog;
}
export async function deleteMedicationLog(id: number): Promise<void> {
  await db.medicationLogs.delete(id);
}

// --- Medical Records ---
export async function getMedicalRecords(patientId: number): Promise<MedicalRecord[]> {
  const list = await db.medicalRecords.where("patientId").equals(patientId).toArray();
  return list.sort((a, b) => b.date.localeCompare(a.date));
}
export async function getMedicalRecord(id: number): Promise<MedicalRecord | undefined> {
  return db.medicalRecords.get(id);
}
export async function createMedicalRecord(data: Omit<MedicalRecord, "id">): Promise<MedicalRecord> {
  const id = await db.medicalRecords.add(data as MedicalRecord);
  return { ...data, id } as MedicalRecord;
}
export async function updateMedicalRecord(id: number, data: Partial<MedicalRecord>): Promise<MedicalRecord> {
  await db.medicalRecords.update(id, data);
  return (await db.medicalRecords.get(id))!;
}
export async function deleteMedicalRecord(id: number): Promise<void> {
  await db.medicalRecords.delete(id);
}

// --- Vitals ---
export async function getVitals(patientId: number): Promise<Vital[]> {
  const list = await db.vitals.where("patientId").equals(patientId).toArray();
  // Newest day first; within a day, latest time first, then most recently entered.
  return list.sort((a, b) =>
    b.date.localeCompare(a.date) ||
    (b.time || "").localeCompare(a.time || "") ||
    (b.id ?? 0) - (a.id ?? 0),
  );
}
export async function createVital(data: Omit<Vital, "id">): Promise<Vital> {
  const id = await db.vitals.add(data as Vital);
  return { ...data, id } as Vital;
}
export async function deleteVital(id: number): Promise<void> {
  await db.vitals.delete(id);
}

// --- Emergency Contacts ---
export async function getEmergencyContacts(patientId: number): Promise<EmergencyContact[]> {
  return db.emergencyContacts.where("patientId").equals(patientId).toArray();
}
export async function createEmergencyContact(data: Omit<EmergencyContact, "id">): Promise<EmergencyContact> {
  const id = await db.emergencyContacts.add(data as EmergencyContact);
  return { ...data, id } as EmergencyContact;
}
export async function updateEmergencyContact(id: number, data: Partial<EmergencyContact>): Promise<EmergencyContact> {
  await db.emergencyContacts.update(id, data);
  return (await db.emergencyContacts.get(id))!;
}
export async function deleteEmergencyContact(id: number): Promise<void> {
  await db.emergencyContacts.delete(id);
}

// --- Pharmacies ---
export async function getPharmacies(patientId: number): Promise<Pharmacy[]> {
  return db.pharmacies.where("patientId").equals(patientId).toArray();
}
export async function getPharmacy(id: number): Promise<Pharmacy | undefined> {
  return db.pharmacies.get(id);
}
export async function createPharmacy(data: Omit<Pharmacy, "id">): Promise<Pharmacy> {
  const id = await db.pharmacies.add(data as Pharmacy);
  return { ...data, id } as Pharmacy;
}
export async function updatePharmacy(id: number, data: Partial<Pharmacy>): Promise<Pharmacy> {
  await db.pharmacies.update(id, data);
  return (await db.pharmacies.get(id))!;
}
export async function deletePharmacy(id: number): Promise<void> {
  await db.pharmacies.delete(id);
}

// --- Notes ---
export async function getNotes(patientId: number): Promise<Note[]> {
  const list = await db.notes.where("patientId").equals(patientId).toArray();
  return list.sort((a, b) => {
    const dateOrder = b.date.localeCompare(a.date);
    return dateOrder || b.createdAt.localeCompare(a.createdAt);
  });
}
export async function createNote(data: Omit<Note, "id">): Promise<Note> {
  const flaggedForDoctor = noteIsFlaggedForDoctor(data);
  const withDefaults: Note = {
    ...data,
    category: noteCategory(data),
    flaggedForDoctor,
    flaggedPhysicianId: flaggedForDoctor && typeof data.flaggedPhysicianId === "number"
      ? data.flaggedPhysicianId
      : null,
  };
  const id = await db.notes.add(withDefaults);
  return { ...withDefaults, id };
}
export async function updateNote(id: number, data: Partial<Note>): Promise<Note> {
  await db.notes.update(id, data);
  return (await db.notes.get(id))!;
}
export async function deleteNote(id: number): Promise<void> {
  await db.transaction("rw", db.notes, db.noteUpdates, async () => {
    await db.noteUpdates.where("noteId").equals(id).delete();
    await db.notes.delete(id);
  });
}

// --- Note Updates ---
export async function getNoteUpdates(noteIds: number[]): Promise<NoteUpdate[]> {
  if (noteIds.length === 0) return [];
  const list = await db.noteUpdates.where("noteId").anyOf(noteIds).toArray();
  return list.sort((a, b) => {
    const dateOrder = a.date.localeCompare(b.date);
    return dateOrder || a.createdAt.localeCompare(b.createdAt);
  });
}
export async function createNoteUpdate(data: Omit<NoteUpdate, "id">): Promise<NoteUpdate> {
  const id = await db.noteUpdates.add(data as NoteUpdate);
  return { ...data, id } as NoteUpdate;
}
export async function updateNoteUpdate(id: number, data: Partial<NoteUpdate>): Promise<NoteUpdate> {
  await db.noteUpdates.update(id, data);
  return (await db.noteUpdates.get(id))!;
}
export async function deleteNoteUpdate(id: number): Promise<void> {
  await db.noteUpdates.delete(id);
}

// --- Reminder Sound Preferences ---
const defaultReminderSoundPreferences = {
  appointmentsEnabled: 0,
  appointmentsSound: "soft-chime",
  medicationsEnabled: 0,
  medicationsSound: "clear-bell",
  vitalsEnabled: 0,
  vitalsSound: "soft-chime",
};

export async function getReminderSoundPreferences(patientId: number): Promise<ReminderSoundPreferences> {
  const existing = await db.reminderSoundPreferences.where("patientId").equals(patientId).first();

  if (existing) return existing;

  const created: ReminderSoundPreferences = {
    patientId,
    ...defaultReminderSoundPreferences,
  };

  const id = await db.reminderSoundPreferences.add(created);
  return { ...created, id };
}

export async function updateReminderSoundPreferences(
  patientId: number,
  data: Partial<ReminderSoundPreferences>,
): Promise<ReminderSoundPreferences> {
  const existing = await db.reminderSoundPreferences.where("patientId").equals(patientId).first();

  if (!existing) {
    const created: ReminderSoundPreferences = {
      patientId,
      ...defaultReminderSoundPreferences,
      ...data,
    };
    const id = await db.reminderSoundPreferences.add(created);
    return { ...created, id };
  }

  await db.reminderSoundPreferences.update(existing.id!, data);
  return (await db.reminderSoundPreferences.get(existing.id!))!;
}

// --- Care log (MedRecords Care) ---
/** Entries for one person between two ISO instants (inclusive start, exclusive end), newest first. */
export async function getCareEntries(patientId: number, fromIso: string, toIso: string): Promise<CareEntry[]> {
  const list = await db.careEntries
    .where("[patientId+at]")
    .between([patientId, fromIso], [patientId, toIso], true, false)
    .toArray();
  return list.sort((a, b) => b.at.localeCompare(a.at) || (b.id ?? 0) - (a.id ?? 0));
}
export async function createCareEntry(data: Omit<CareEntry, "id">): Promise<CareEntry> {
  const id = await db.careEntries.add(data as CareEntry);
  return { ...data, id } as CareEntry;
}
export async function updateCareEntry(id: number, data: Partial<CareEntry>): Promise<CareEntry> {
  await db.careEntries.update(id, data);
  return (await db.careEntries.get(id))!;
}
/** True when an entry copied from a caregiver's phone is already here (any patient). */
export async function hasCareEntrySource(sourceId: string): Promise<boolean> {
  return (await db.careEntries.where("sourceId").equals(sourceId).count()) > 0;
}
export async function deleteCareEntry(id: number): Promise<void> {
  await db.careEntries.delete(id);
}

// --- Medical Spending ---
/** Every expense dated in `year`, all people, newest first. */
export async function getExpensesForYear(year: number): Promise<MedicalExpense[]> {
  const list = await db.medicalExpenses
    .where("date")
    .between(`${year}-01-01`, `${year}-12-31\uffff`, true, true)
    .toArray();
  return list.sort((a, b) => b.date.localeCompare(a.date) || (b.id ?? 0) - (a.id ?? 0));
}
/** Years that have at least one expense, newest first. */
export async function getExpenseYears(): Promise<number[]> {
  const keys = (await db.medicalExpenses.orderBy("date").uniqueKeys()) as string[];
  const years = new Set<number>();
  for (const k of keys) {
    const y = Number(String(k).slice(0, 4));
    if (y) years.add(y);
  }
  return Array.from(years).sort((a, b) => b - a);
}
export async function createExpense(data: Omit<MedicalExpense, "id">): Promise<MedicalExpense> {
  const id = await db.medicalExpenses.add(data as MedicalExpense);
  return { ...data, id } as MedicalExpense;
}
export async function updateExpense(id: number, data: Partial<MedicalExpense>): Promise<MedicalExpense> {
  await db.medicalExpenses.update(id, data);
  return (await db.medicalExpenses.get(id))!;
}
export async function deleteExpense(id: number): Promise<void> {
  await db.medicalExpenses.delete(id);
}
export async function getSpendingPlan(year: number): Promise<SpendingPlan | null> {
  return (await db.spendingPlans.where("year").equals(year).first()) ?? null;
}
export async function saveSpendingPlan(plan: SpendingPlan): Promise<SpendingPlan> {
  const existing = await db.spendingPlans.where("year").equals(plan.year).first();
  const { id, ...rest } = plan;
  if (existing?.id) {
    await db.spendingPlans.update(existing.id, rest);
    return (await db.spendingPlans.get(existing.id))!;
  }
  const newId = await db.spendingPlans.add(rest as SpendingPlan);
  return { ...rest, id: newId } as SpendingPlan;
}

// ==================== Backup ====================
export async function exportAllData() {
  return {
    // v8 adds note categories and appointment flags. Older backups still import
    // cleanly since records are spread field-for-field on restore.
    // v9 adds MedRecords Care log entries and structured patient conditions.
    // v10 adds Medical Spending expenses and yearly plan/account amounts.
    version: 10,
    exportedAt: new Date().toISOString(),
    patients: await db.patients.toArray(),
    physicians: await db.physicians.toArray(),
    appointments: await db.appointments.toArray(),
    medications: await db.medications.toArray(),
    medicationLogs: await db.medicationLogs.toArray(),
    medicalRecords: await db.medicalRecords.toArray(),
    vitals: await db.vitals.toArray(),
    emergencyContacts: await db.emergencyContacts.toArray(),
    pharmacies: await db.pharmacies.toArray(),
    reminderSoundPreferences: await db.reminderSoundPreferences.toArray(),
    notes: await db.notes.toArray(),
    noteUpdates: await db.noteUpdates.toArray(),
    careEntries: await db.careEntries.toArray(),
    medicalExpenses: await db.medicalExpenses.toArray(),
    spendingPlans: await db.spendingPlans.toArray(),
  };
}

export async function importAllData(data: any): Promise<void> {
  // Clear everything
  await db.transaction("rw", db.tables, async () => {
    for (const table of db.tables) {
      await table.clear();
    }
  });

  // Import patients (or create default for v1 backups)
  const patientIdMap: Record<number, number> = {};
  if (data.patients?.length) {
    for (const p of data.patients) {
      const oldId = p.id;
      const { id, ...rest } = p;
      const newId = await db.patients.add(rest);
      patientIdMap[oldId] = newId;
    }
  } else {
    const newId = await db.patients.add({ name: "My Records", relationship: "Self", dateOfBirth: null, color: "#3b82f6" });
    patientIdMap[1] = newId;
  }

  // Import physicians
  const physicianIdMap: Record<number, number> = {};
  if (data.physicians?.length) {
    for (const p of data.physicians) {
      const oldId = p.id;
      const { id, ...rest } = p;
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      const newId = await db.physicians.add(rest);
      physicianIdMap[oldId] = newId;
    }
  }

  // Import appointments
  const appointmentIdMap: Record<number, number> = {};
  if (data.appointments?.length) {
    for (const a of data.appointments) {
      const oldId = a.id;
      const { id, ...rest } = a;
      if (rest.physicianId && physicianIdMap[rest.physicianId]) {
        rest.physicianId = physicianIdMap[rest.physicianId];
      }
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      const newId = await db.appointments.add(rest);
      if (oldId != null) appointmentIdMap[oldId] = newId;
    }
  }

  // Import medications
  const medicationIdMap: Record<number, number> = {};
  if (data.medications?.length) {
    for (const m of data.medications) {
      const oldId = m.id;
      const { id, ...rest } = m;
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      const newId = await db.medications.add(rest);
      medicationIdMap[oldId] = newId;
    }
  }

  // Import medication logs
  if (data.medicationLogs?.length) {
    for (const l of data.medicationLogs) {
      const { id, ...rest } = l;
      if (rest.medicationId && medicationIdMap[rest.medicationId]) {
        rest.medicationId = medicationIdMap[rest.medicationId];
      }
      await db.medicationLogs.add(rest);
    }
  }

  // Import medical records
  if (data.medicalRecords?.length) {
    for (const r of data.medicalRecords) {
      const { id, ...rest } = r;
      if (rest.physicianId && physicianIdMap[rest.physicianId]) {
        rest.physicianId = physicianIdMap[rest.physicianId];
      }
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      // Appointments get new ids on restore, so carry the link across.
      if (rest.appointmentId != null) rest.appointmentId = appointmentIdMap[rest.appointmentId] ?? null;
      await db.medicalRecords.add(rest);
    }
  }

  // Import vitals
  if (data.vitals?.length) {
    for (const v of data.vitals) {
      const { id, ...rest } = v;
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      await db.vitals.add(rest);
    }
  }

  // Import emergency contacts
  if (data.emergencyContacts?.length) {
    for (const c of data.emergencyContacts) {
      const { id, ...rest } = c;
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      await db.emergencyContacts.add(rest);
    }
  }

   // Import pharmacies
  if (data.pharmacies?.length) {
    for (const p of data.pharmacies) {
      const { id, ...rest } = p;
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      await db.pharmacies.add(rest);
    }
  }

  if (data.reminderSoundPreferences?.length) {
    for (const pref of data.reminderSoundPreferences) {
      const { id, patientId, ...rest } = pref;
      await db.reminderSoundPreferences.add({
        patientId: patientIdMap[patientId] || patientId,
        ...rest,
      } as ReminderSoundPreferences);
    }
  }

  // Import notes before note updates so each follow-up can link to its
  // newly assigned parent note id.
  const noteIdMap: Record<number, number> = {};
  if (data.notes?.length) {
    for (const note of data.notes) {
      const oldId = note.id;
      const { id, ...rest } = note;
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      if (typeof rest.flaggedPhysicianId === "number") {
        rest.flaggedPhysicianId = physicianIdMap[rest.flaggedPhysicianId] ?? null;
      }
      const newId = await db.notes.add(rest as Note);
      noteIdMap[oldId] = newId;
    }
  }

  // Follow-ups are imported last because their parent note ids are reassigned
  // during restore. Skip a malformed orphan rather than restoring it without
  // a valid parent note.
  if (data.noteUpdates?.length) {
    for (const update of data.noteUpdates) {
      const { id, ...rest } = update;
      const noteId = noteIdMap[rest.noteId];
      if (noteId) {
        await db.noteUpdates.add({ ...rest, noteId } as NoteUpdate);
      }
    }
  }

  // Care log entries. A caregiver entry (sourceId) is restored once even if
  // a backup somehow carries it twice.
  if (data.careEntries?.length) {
    const seen = new Set<string>();
    for (const entry of data.careEntries) {
      const { id, ...rest } = entry;
      if (!rest.at || !rest.kind) continue;
      if (rest.sourceId) {
        if (seen.has(rest.sourceId)) continue;
        seen.add(rest.sourceId);
      }
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      await db.careEntries.add(rest as CareEntry);
    }
  }

  // Medical Spending. Expenses follow their person's new id; each year's plan
  // re-keys its per-person deductibles the same way.
  if (data.medicalExpenses?.length) {
    for (const expense of data.medicalExpenses) {
      const { id, ...rest } = expense;
      if (!rest.date || typeof rest.amount !== "number") continue;
      rest.patientId = patientIdMap[rest.patientId] || patientIdMap[1] || 1;
      await db.medicalExpenses.add(rest as MedicalExpense);
    }
  }
  if (data.spendingPlans?.length) {
    const seenYears = new Set<number>();
    for (const plan of data.spendingPlans) {
      const { id, ...rest } = plan;
      if (!rest.year || seenYears.has(rest.year)) continue;
      seenYears.add(rest.year);
      if (rest.people) {
        const people: Record<string, unknown> = {};
        for (const [oldId, value] of Object.entries(rest.people)) {
          const newId = patientIdMap[Number(oldId)];
          if (newId) people[String(newId)] = value;
        }
        rest.people = people;
      }
      await db.spendingPlans.add(rest as SpendingPlan);
    }
  }
}
