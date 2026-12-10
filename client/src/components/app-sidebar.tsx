import { useState, useRef, useEffect } from "react";
import {
  LayoutDashboard, CalendarDays, Pill, Stethoscope, FileText,
  HeartPulse, Phone, Building2, IdCard, Sun, Moon, Download, Upload,
  Plus, X, Check, ChevronDown, Pencil, Trash2, NotebookPen,
  History, Sparkles, ClipboardList, Wallet,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarHeader, SidebarFooter,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSidebar } from "@/components/ui/sidebar";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTheme } from "@/lib/theme";
import { queryClient } from "@/lib/queryClient";
import { usePatient } from "@/lib/patient-context";
import { useToast } from "@/hooks/use-toast";
import { recordBackupExport } from "@/components/backup-reminder-card";
import { useMutation } from "@tanstack/react-query";
import {
  createPatient, updatePatient, deletePatient as deletePatientDb,
  exportAllData, importAllData, getPatients,
} from "@/lib/db";
import { saveJsonBackup, isIosLike } from "@/lib/save-backup";
import { GF_KEY, noteRestoredBackup, useMax } from "@/lib/plan";
import { MaxTag } from "@/components/max-lock";
import { PersonAvatar } from "@/components/person-chip";
import { useQuery } from "@tanstack/react-query";
import { listSharedPeople } from "@/lib/care-share";
import { useCare } from "@/lib/care-plan";
import { formatPersonName, formatTitleCase } from "@/lib/format-name";
import type { Patient } from "@shared/schema";

function normalizePatientFields<T extends Partial<Patient>>(data: T): T {
  return {
    ...data,
    name: data.name ? formatPersonName(data.name) : data.name,
    relationship: data.relationship ? formatTitleCase(data.relationship) : data.relationship,
  };
}

type NavItem = { title: string; url: string; icon: typeof LayoutDashboard; max?: boolean; care?: boolean };

// Short groups so the menu is quick to scan on a phone.
const navGroups: { label: string | null; items: NavItem[] }[] = [
  {
    label: null,
    items: [
      { title: "Dashboard", url: "/", icon: LayoutDashboard },
      { title: "Profile", url: "/profile", icon: IdCard },
    ],
  },
  {
    label: "Everyday",
    items: [
      { title: "Appointments", url: "/appointments", icon: CalendarDays },
      { title: "Medications", url: "/medications", icon: Pill },
      { title: "Care Log", url: "/care", icon: ClipboardList, care: true },
    ],
  },
  {
    label: "Records",
    items: [
      { title: "Medical Records", url: "/records", icon: FileText, max: true },
      { title: "Notes", url: "/notes", icon: NotebookPen },
      { title: "Timeline", url: "/timeline", icon: History, max: true },
      { title: "Vitals", url: "/vitals", icon: HeartPulse, max: true },
      { title: "Medical Spending", url: "/spending", icon: Wallet, max: true },
    ],
  },
  {
    label: "Contacts",
    items: [
      { title: "Physicians", url: "/physicians", icon: Stethoscope },
      { title: "Pharmacies", url: "/pharmacies", icon: Building2 },
      { title: "Emergency Contacts", url: "/emergency", icon: Phone },
    ],
  },
];

// The selected item keeps white text on the blue gradient (the menu button's own
// active colors would otherwise turn the text blue). On touch screens, a tapped
// item shouldn't stay highlighted like a mouse hover.
const ACTIVE_CLASS = "gradient-primary !text-white font-semibold hover:!text-white [&>svg]:!text-white";
const IDLE_CLASS = "[@media(hover:none)]:hover:bg-transparent [@media(hover:none)]:hover:text-sidebar-foreground";

const AVATAR_COLORS = [
  "#3b82f6", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", "#ef4444",
  "#0d9488", "#4f46e5", "#ea580c", "#65a30d", "#be123c", "#475569",
];

/** Free covers 6 people; Max and Care have no cap. */
export const FREE_PEOPLE = 6;

const PatientAvatar = PersonAvatar;

function PatientSwitcher() {
  const { patients, activePatient, activePatientId, setActivePatientId } = usePatient();
  const unlimitedPeople = useMax();
  const [expanded, setExpanded] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [newName, setNewName] = useState("");
  const [newRelationship, setNewRelationship] = useState("");
  const [newColor, setNewColor] = useState(AVATAR_COLORS[0]);
  const { toast } = useToast();

  const createMut = useMutation({
    mutationFn: async (data: any) => {
      const existing = await getPatients();
      if (!unlimitedPeople && existing.length >= FREE_PEOPLE)
        throw new Error(`MedRecords Free includes ${FREE_PEOPLE} people. Get MedRecords Max to add more.`);
      return createPatient(normalizePatientFields(data));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      setShowAdd(false);
      setNewName("");
      setNewRelationship("");
      toast({ title: "Family member added" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: any }) => updatePatient(id, normalizePatientFields(data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      setEditingId(null);
      toast({ title: "Updated" });
    },
  });

  const deleteMut = useMutation({
    mutationFn: async (id: number) => {
      const existing = await getPatients();
      if (existing.length <= 1) throw new Error("Cannot delete the last family member");
      return deletePatientDb(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patients"] });
      toast({ title: "Family member removed" });
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  // People with anything shared with caregivers (care log or doses).
  const { data: sharedIds = [] } = useQuery({ queryKey: ["shared-people"], queryFn: listSharedPeople, staleTime: 60000 });

  if (!activePatient) return null;

  return (
    <div className="space-y-1">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2.5 p-2 rounded-lg hover:bg-sidebar-accent/50 transition-colors"
        data-testid="button-patient-switcher"
      >
        <PatientAvatar patient={activePatient} />
        <div className="flex-1 min-w-0 text-left">
          <p className="text-base font-heading font-semibold text-sidebar-foreground truncate">
            {activePatient.name}
          </p>
          {activePatient.relationship && (
            <p className="text-xs text-muted-foreground leading-tight mt-0.5">{activePatient.relationship}</p>
          )}
        </div>
        <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && (
        <div className="space-y-1 pl-1 pr-1">
          {patients.map((p) => {
            if (editingId === p.id) {
              return (
                <div key={p.id} className="p-2 rounded-lg bg-sidebar-accent/30 space-y-2">
                  <Input
                    defaultValue={p.name}
                    className="h-7 text-xs"
                    data-testid={`input-edit-patient-${p.id}`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        updateMut.mutate({ id: p.id!, data: { name: (e.target as HTMLInputElement).value } });
                      }
                    }}
                    onBlur={(e) => {
                      if (e.target.value !== p.name) {
                        updateMut.mutate({ id: p.id!, data: { name: e.target.value } });
                      } else {
                        setEditingId(null);
                      }
                    }}
                    autoFocus
                  />
                </div>
              );
            }
            return (
              <div
                key={p.id}
                className={`flex items-center gap-2 p-1.5 rounded-lg cursor-pointer transition-colors group ${
                  p.id === activePatientId ? "bg-primary/10" : "hover:bg-sidebar-accent/30"
                }`}
              >
                <div
                  className="flex items-center gap-2 flex-1 min-w-0"
                  onClick={() => { setActivePatientId(p.id!); setExpanded(false); }}
                  data-testid={`button-select-patient-${p.id}`}
                >
                  <PatientAvatar patient={p} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{p.name}</p>
                    {(p.relationship || sharedIds.includes(p.id!)) && (
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {p.relationship}
                        {sharedIds.includes(p.id!) && (
                          <span className="ml-1 rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary" data-testid={`badge-shared-${p.id}`}>
                            Shared
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                </div>
                {p.id === activePatientId && <Check className="w-3.5 h-3.5 text-primary flex-shrink-0" />}
                <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                  <button
                    onClick={(e) => { e.stopPropagation(); setEditingId(p.id!); }}
                    className="p-1 rounded hover:bg-sidebar-accent"
                    data-testid={`button-edit-patient-${p.id}`}
                  >
                    <Pencil className="w-3 h-3 text-muted-foreground" />
                  </button>
                  {patients.length > 1 && (
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteMut.mutate(p.id!); }}
                      className="p-1 rounded hover:bg-destructive/10"
                      data-testid={`button-delete-patient-${p.id}`}
                    >
                      <Trash2 className="w-3 h-3 text-destructive" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {showAdd ? (
            <div className="p-2 rounded-lg bg-sidebar-accent/30 space-y-2">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onBlur={(e) => setNewName(formatPersonName(e.target.value))}
                placeholder="Name"
                className="h-11 text-sm"
                data-testid="input-new-patient-name"
                autoFocus
              />
              <Input
                value={newRelationship}
                onChange={(e) => setNewRelationship(e.target.value)}
                onBlur={(e) => setNewRelationship(formatTitleCase(e.target.value))}
                placeholder="Relationship (e.g. Spouse, Child)"
                className="h-11 text-sm"
                data-testid="input-new-patient-relationship"
              />
              <div className="flex flex-wrap gap-1 items-center">
                <Label className="w-full text-[10px] text-muted-foreground">Color:</Label>
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setNewColor(c)}
                    className={`w-11 h-11 rounded-full border-2 transition-all ${newColor === c ? "border-foreground scale-110" : "border-transparent"}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <div className="flex gap-1.5 justify-end">
                <Button size="sm" variant="ghost" className="h-11 text-sm px-3" onClick={() => setShowAdd(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  className="h-11 text-sm px-3 gradient-primary text-white border-none"
                  onClick={() => createMut.mutate({ name: newName, relationship: newRelationship || null, dateOfBirth: null, color: newColor })}
                  disabled={!newName.trim()}
                  data-testid="button-save-new-patient"
                >
                  Add
                </Button>
              </div>
            </div>
          ) : unlimitedPeople || patients.length < FREE_PEOPLE ? (
            <button
              onClick={() => { setShowAdd(true); setNewColor(AVATAR_COLORS[patients.length % AVATAR_COLORS.length]); }}
              className="flex items-center gap-2 p-1.5 rounded-lg text-xs text-muted-foreground hover:bg-sidebar-accent/30 transition-colors w-full"
              data-testid="button-add-family-member"
            >
              <div className="w-7 h-7 rounded-full border-2 border-dashed border-muted-foreground/30 flex items-center justify-center">
                <Plus className="w-3.5 h-3.5" />
              </div>
              Add Family Member
            </button>
          ) : (
            <p className="text-xs text-muted-foreground text-center py-1" data-testid="text-people-limit">
              Free includes {FREE_PEOPLE} people.{" "}
              <Link href="/max" className="underline font-medium text-foreground">Get Max to add more</Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function AppSidebar() {
  const [location] = useLocation();
  const { theme, toggle } = useTheme();
  const { toast } = useToast();
  const { setOpenMobile, openMobile } = useSidebar();
  // When the phone menu opens, bring the selected page into view.
  useEffect(() => {
    if (!openMobile) return;
    const t = setTimeout(() => {
      document.querySelector('[data-sidebar="content"] [data-active="true"]')?.scrollIntoView({ block: "nearest" });
    }, 50);
    return () => clearTimeout(t);
  }, [openMobile, location]);
  const isMobile = useIsMobile();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const hasMax = useMax();
  const care = useCare();
  const [loading, setLoading] = useState(false);

  const handleSaveData = async () => {
    setSaving(true);
    try {
      const data: any = await exportAllData();
      // Carries grandfathered Max to a new phone when this backup is restored.
      try {
        if (localStorage.getItem(GF_KEY) === "1") data.mrMaxGrandfathered = true;
      } catch {
        /* ignore */
      }
      const filename = "MedRecords-Backup.json"; // fixed name so Files offers to replace the old backup
      const outcome = await saveJsonBackup({
        filename,
        json: JSON.stringify(data, null, 2),
        // File only, no title or text: extras make iOS put message contacts
        // ahead of "Save to Files" in the share sheet.
        filesOnly: true,
      });
      if (outcome.kind === "shared" || outcome.kind === "downloaded") {
        recordBackupExport();
      }
      if (outcome.kind === "shared") {
        // navigator.share only resolves once the user has finished choosing a
        // destination, so this fires after the save — past tense, not advice.
        toast({
          title: "Data Saved",
          description: isIosLike()
            ? "Your backup went to the app you picked."
            : "Your backup went to the destination you chose.",
        });
      } else if (outcome.kind === "downloaded") {
        toast({ title: "Data Saved", description: `Downloaded ${filename}.` });
      } else if (outcome.kind === "cancelled") {
        toast({ title: "Save cancelled", description: "Your data is unchanged." });
      } else {
        toast({ title: "Error", description: "Could not save data. Please try again.", variant: "destructive" });
      }
    } catch {
      toast({ title: "Error", description: "Could not save data. Please try again.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleLoadData = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data.version) throw new Error("Invalid backup file");
      await importAllData(data);
      noteRestoredBackup(data);
      await queryClient.invalidateQueries();
      toast({ title: "Data Loaded", description: "Your records have been restored." });
    } catch {
      toast({ title: "Error", description: "Could not load data. Make sure you selected a valid backup file.", variant: "destructive" });
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <Sidebar>
      <SidebarHeader className="p-2 border-b border-sidebar-border">
        <PatientSwitcher />
      </SidebarHeader>
      <SidebarContent className="gap-0">
        {navGroups.map((group, gi) => (
          <SidebarGroup key={group.label ?? gi} className="py-1">
            {group.label && (
              <SidebarGroupLabel className="h-7 font-heading text-xs font-semibold uppercase tracking-wider">
                {group.label}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const isActive = location === item.url || (item.url !== "/" && location.startsWith(item.url));
                  return (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton
                        asChild
                        data-active={isActive}
                        className={`h-10 ${isActive ? ACTIVE_CLASS : IDLE_CLASS}`}
                      >
                        <Link
                          href={item.url}
                          data-testid={`nav-${item.title.toLowerCase().replace(/\s+/g, "-")}`}
                          onClick={() => { if (isMobile) setOpenMobile(false); }}
                        >
                          <item.icon className="w-5 h-5" />
                          <span className="font-body text-base font-medium">{item.title}</span>
                          {item.max && !hasMax && <MaxTag className="ml-auto opacity-80" />}
                          {item.care && item.care && !care && (
                            <span className="ml-auto rounded-full bg-primary px-[0.48em] pt-[0.26em] pb-[0.22em] text-[0.72em] font-extrabold uppercase leading-none tracking-wider text-primary-foreground opacity-80">
                              Care
                            </span>
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
        <SidebarGroup className="py-1">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  data-active={location === "/max"}
                  className={`h-10 ${location === "/max" ? ACTIVE_CLASS : IDLE_CLASS}`}
                >
                  <Link href="/max" data-testid="nav-max" onClick={() => { if (isMobile) setOpenMobile(false); }}>
                    <Sparkles className="w-5 h-5" />
                    <span className="font-body text-base font-medium">{hasMax ? "MedRecords Max" : "Get MedRecords Max"}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="p-2 border-t border-sidebar-border">
        <div className="flex gap-1.5">
          <Button
            variant="outline"
            size="sm"
            onClick={handleSaveData}
            disabled={saving}
            className="flex-1 min-w-0 h-10 gap-1 font-body text-xs font-semibold px-1"
            data-testid="button-save-data"
          >
            <Download className="w-4 h-4 flex-shrink-0" />
            <span className="truncate">{saving ? "Saving..." : "Save My Data"}</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={loading}
            className="flex-1 min-w-0 h-10 gap-1 font-body text-xs font-semibold px-1"
            data-testid="button-load-data"
          >
            <Upload className="w-4 h-4 flex-shrink-0" />
            <span className="truncate">{loading ? "Loading..." : "Load My Data"}</span>
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleLoadData}
            className="hidden"
            data-testid="input-load-file"
          />
        <Button
          variant="outline"
          size="icon"
          onClick={toggle}
          className="h-10 w-10 shrink-0"
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Light mode" : "Dark mode"}
          data-testid="button-theme-toggle"
        >
          {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </Button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
