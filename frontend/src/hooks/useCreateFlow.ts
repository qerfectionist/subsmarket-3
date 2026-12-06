import { useEffect, useState, type FormEvent } from "react";
import type { Tab } from "../appTypes";
import type { AccountListing, Family, FamilyCreate, FamilyService, FamilyType, MarketplaceListing, User } from "../types";
import { normalizeText } from "../format";
import { nextPaymentDateFor, servicePopularity, type CreateStep } from "../components/families/createFamilyForm";
import type { CreateCategory } from "../components/CreateCategoryPicker";
import type { PayoutProgress } from "../components/families/createPayoutParts";
import {
  newDraftId,
  useCreateFamilyDrafts,
  WIZARD_START,
  type CreateFamilyDraft,
  type CreateWizardState
} from "./useCreateFamilyDraft";
import { useCreateFamily } from "./useApi";
import { setTelegramClosingConfirmation } from "../telegram";
import { incrementCreatedFamilyCount, readSavedPayout, writeSavedPayout } from "../utils/savedPayout";

export function popularFirst<T extends { slug: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => servicePopularity(a.slug) - servicePopularity(b.slug));
}

export const emptyCreateForm: FamilyCreate = {
  service_id: "",
  plan_name: null,
  full_speed_gb: null,
  period: "monthly",
  max_members: 6,
  total_price_kzt: 3800,
  payment_day: 15,
  next_payment_date: nextPaymentDateFor(15),
  description: "",
  owner_rules: "",
  payment_bank: "kaspi",
  payment_phone: "",
  payment_recipient_name: "",
  chat_kind: "telegram",
  whatsapp_chat_url: null,
  telegram_chat_token: null,
  is_search_visible: true
};

export interface UseCreateFlowOptions {
  user: User | null;
  tab: Tab;
  familyType: FamilyType;
  setFamilyType: (type: FamilyType) => void;
  setTab: (tab: Tab) => void;
  services: FamilyService[];
  typedServices: FamilyService[];
  createBackTab: Tab;
  setMyProductScope: (scope: "families" | "accounts" | "gigabytes") => void;
  setCreatedFamilyId: (id: string | null) => void;
  busy: string | null;
  runMutation: (label: string, action: () => Promise<unknown>) => Promise<unknown>;
}

export function useCreateFlow({
  user,
  tab,
  familyType,
  setFamilyType,
  setTab,
  services,
  typedServices,
  createBackTab,
  setMyProductScope,
  setCreatedFamilyId,
  busy,
  runMutation
}: UseCreateFlowOptions) {
  const [createForm, setCreateForm] = useState<FamilyCreate>(emptyCreateForm);
  const [createScope, setCreateScope] = useState<"home" | "families" | "accounts" | "gigabytes">("home");
  const [createFamilyStep, setCreateFamilyStep] = useState<CreateStep>("service");
  const [createFamilyExitOnInitialStep, setCreateFamilyExitOnInitialStep] = useState(false);
  const [createWizard, setCreateWizard] = useState<CreateWizardState>(WIZARD_START);
  const [resumeProgress, setResumeProgress] = useState<PayoutProgress | undefined>(undefined);
  const [createEntry, setCreateEntry] = useState(0);
  const [createFromMenu, setCreateFromMenu] = useState(false);
  const [createPreset, setCreatePreset] = useState<string | null>(null);
  const [createRepeat, setCreateRepeat] = useState<AccountListing | MarketplaceListing | null>(null);
  const [activeDraftId, setActiveDraftId] = useState(newDraftId);

  const createFamilyMutation = useCreateFamily();

  const {
    drafts: familyDrafts,
    remove: removeFamilyDraft
  } = useCreateFamilyDrafts({
    userId: user?.id ?? null,
    active: tab === "create" && createScope === "families",
    draftId: activeDraftId,
    form: createForm,
    familyType,
    wizard: createWizard
  });

  function selectedService() {
    return services.find((service) => service.id === createForm.service_id) ?? null;
  }

  function changeFamilyType(nextType: FamilyType) {
    const nextServices = popularFirst(services.filter((service) => service.family_type === nextType));
    setFamilyType(nextType);
    setCreateForm((current) => ({
      ...current,
      service_id: "",
      plan_name: nextType === "tariff" ? current.plan_name : null,
      full_speed_gb: nextType === "tariff" ? current.full_speed_gb : null,
      total_price_kzt: nextType === "tariff" ? 0 : current.total_price_kzt || emptyCreateForm.total_price_kzt,
      period: "monthly",
      max_members: Math.min(current.max_members, nextServices[0]?.max_members ?? 8)
    }));
  }

  function pickCreateService(next: FamilyService) {
    const nextType: FamilyType = next.family_type === "tariff" ? "tariff" : "subscription";
    setFamilyType(nextType);
    setCreateForm((current) => ({
      ...current,
      service_id: next.id,
      plan_name: nextType === "tariff" ? current.plan_name : null,
      full_speed_gb: nextType === "tariff" ? current.full_speed_gb : null,
      period: "monthly",
      max_members: Math.min(Math.max(current.max_members, 2), next.max_members)
    }));
  }

  async function handleCreateFamily(event: FormEvent) {
    event.preventDefault();
    await runMutation("create-family", async () => {
      const payload: FamilyCreate = {
        ...createForm,
        plan_name: normalizeText(createForm.plan_name),
        full_speed_gb:
          selectedService()?.family_type === "tariff" ? createForm.full_speed_gb : null,
        period: "monthly",
        description: normalizeText(createForm.description),
        owner_rules: normalizeText(createForm.owner_rules),
        payment_recipient_name: normalizeText(createForm.payment_recipient_name),
        whatsapp_chat_url:
          createForm.chat_kind === "whatsapp"
            ? normalizeText(createForm.whatsapp_chat_url)
            : null,
        telegram_chat_token:
          createForm.chat_kind === "telegram"
            ? normalizeText(createForm.telegram_chat_token)
            : null
      };
      const created = await createFamilyMutation.mutateAsync(payload);
      writeSavedPayout(user?.id ?? null, {
        payment_bank: payload.payment_bank,
        payment_phone: payload.payment_phone,
        payment_recipient_name: payload.payment_recipient_name ?? ""
      });
      incrementCreatedFamilyCount(user?.id ?? null);
      removeFamilyDraft(activeDraftId);
      setActiveDraftId(newDraftId());
      setCreateForm({ ...emptyCreateForm, max_members: 6 });
      setCreatedFamilyId(created.family.id);
      setTab("created");
    });
  }

  function startFreshFamily() {
    setActiveDraftId(newDraftId());
    const saved = readSavedPayout(user?.id ?? null);
    if (saved) {
      setResumeProgress({ stage: 3, chat: true });
      setCreateForm({
        ...emptyCreateForm,
        next_payment_date: nextPaymentDateFor(emptyCreateForm.payment_day),
        payment_bank: saved.payment_bank,
        payment_phone: saved.payment_phone,
        payment_recipient_name: saved.payment_recipient_name
      });
      return;
    }
    setResumeProgress(undefined);
    setCreateForm({ ...emptyCreateForm, next_payment_date: nextPaymentDateFor(emptyCreateForm.payment_day) });
  }

  function switchCreateCategory(category: CreateCategory) {
    setCreatePreset(null);
    setCreateRepeat(null);
    if (category === "accounts" || category === "gigabytes") {
      setCreateScope(category);
    } else {
      setCreateScope("families");
      setCreateFamilyStep("service");
      setCreateFamilyExitOnInitialStep(false);
      startFreshFamily();
      changeFamilyType(category);
    }
    setCreateEntry((current) => current + 1);
    setCreateFromMenu(true);
    setTab("create");
  }

  function createFromPopular(next: FamilyService) {
    startFreshFamily();
    pickCreateService(next);
    setCreateScope("families");
    setCreateFamilyStep("terms");
    setCreateFamilyExitOnInitialStep(false);
    setCreateEntry((current) => current + 1);
    setCreateFromMenu(true);
  }

  function resumeFamilyDraft(draft: CreateFamilyDraft) {
    setActiveDraftId(draft.id);
    setFamilyType(draft.familyType);
    setCreateForm({
      ...emptyCreateForm,
      ...draft.form,
      next_payment_date: nextPaymentDateFor(draft.form.payment_day)
    });
    setCreateFamilyStep(draft.step);
    setCreateFamilyExitOnInitialStep(false);
    setResumeProgress(draft.progress);
    setCreateScope("families");
    setCreateEntry((current) => current + 1);
    setCreateFromMenu(true);
    setTab("create");
  }

  function createListingFromPopular(
    scope: "accounts" | "gigabytes",
    slug: string,
    repeat: AccountListing | MarketplaceListing | null = null
  ) {
    setCreatePreset(slug);
    setCreateRepeat(repeat);
    setCreateScope(scope);
    setCreateEntry((current) => current + 1);
    setCreateFromMenu(true);
  }

  function repeatFamily(family: Family) {
    const next = services.find((item) => item.id === family.service_id);
    if (!next) return;
    createFromPopular(next);
    setCreateFamilyExitOnInitialStep(true);
    setCreateForm((current) => ({
      ...current,
      max_members: Math.min(family.max_members, next.max_members),
      total_price_kzt: family.total_price_kzt,
      plan_name: family.plan_name,
      full_speed_gb: family.full_speed_gb ?? null,
      description: family.description,
      owner_rules: family.owner_rules
    }));
  }

  function leaveCreateForm() {
    if (createFromMenu) {
      setCreateScope("home");
      return;
    }
    setTab(createBackTab);
  }

  function openPublishedListing(scope: "accounts" | "gigabytes") {
    setMyProductScope(scope);
    setTab("mine");
  }

  const savedPayoutSnapshot = readSavedPayout(user?.id ?? null);
  const phoneMatchesSaved =
    savedPayoutSnapshot !== null &&
    createForm.payment_phone === savedPayoutSnapshot.payment_phone;
  const nameMatchesSaved =
    savedPayoutSnapshot !== null &&
    (createForm.payment_recipient_name ?? "") === savedPayoutSnapshot.payment_recipient_name;

  const createFormDirty = Boolean(
    tab === "create" &&
      ((createForm.payment_phone.trim().length > 0 && !phoneMatchesSaved) ||
        Boolean(createForm.plan_name?.trim()) ||
        Boolean(createForm.description?.trim()) ||
        Boolean(createForm.owner_rules?.trim()) ||
        (Boolean(createForm.payment_recipient_name?.trim()) && !nameMatchesSaved) ||
        createForm.total_price_kzt !== emptyCreateForm.total_price_kzt)
  );

  useEffect(() => {
    setTelegramClosingConfirmation(Boolean(busy) || createFormDirty);
  }, [busy, createFormDirty]);

  useEffect(() => {
    if (typedServices.length === 0) return;
    setCreateForm((current) =>
      current.service_id && !typedServices.some((s) => s.id === current.service_id)
        ? { ...current, service_id: "" }
        : current
    );
  }, [typedServices]);

  return {
    createForm,
    setCreateForm,
    createScope,
    setCreateScope,
    createFamilyStep,
    setCreateFamilyStep,
    createFamilyExitOnInitialStep,
    createWizard,
    setCreateWizard,
    resumeProgress,
    setResumeProgress,
    createEntry,
    createFromMenu,
    setCreateFromMenu,
    createPreset,
    createRepeat,
    familyDrafts,
    removeFamilyDraft,
    selectedService,
    changeFamilyType,
    pickCreateService,
    handleCreateFamily,
    switchCreateCategory,
    createFromPopular,
    startFreshFamily,
    resumeFamilyDraft,
    createListingFromPopular,
    repeatFamily,
    leaveCreateForm,
    openPublishedListing,
    createFormDirty
  };
}
