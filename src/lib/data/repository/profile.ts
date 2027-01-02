/* Profile, settings and shell bootstrap */

import crypto from "node:crypto";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type {
  LanguageRow,
  ProfileRow,
  UserLanguageRow,
} from "@/types/database";
import type {
  ActiveLanguageContext,
  AppUser,
  ProfileAndActiveLanguage,
  ShellInitialData,
  UpdateSettingsInput,
} from "@/types/domain";
import {
  DEMO_USER_EMAIL,
  DEMO_USER_ID,
  DEMO_USER_NAME,
  getDemoStore,
} from "../demoStore";
import {
  normalizeTimeZone,
} from "@/lib/studyDay";
import { normalizeReadingRange } from "@/lib/krashen";
import {
  buildActiveLanguageContext,
} from "./shared";
import { countDueReviewCards } from "./review";

export async function getCurrentUser(): Promise<AppUser | null> {
  if (!isSupabaseConfigured()) {
    return {
      id: DEMO_USER_ID,
      email: DEMO_USER_EMAIL,
      name: DEMO_USER_NAME,
      isDemo: true,
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const metaName =
    typeof user.user_metadata?.name === "string"
      ? user.user_metadata.name.trim()
      : "";
  const email = user.email ?? "";
  const fallbackName = email ? email.split("@")[0] : "Estudiante";

  return {
    id: user.id,
    email,
    name: metaName || fallbackName,
    isDemo: false,
  };
}
export async function getProfileAndActiveLanguage(
  userId: string
): Promise<ProfileAndActiveLanguage> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const activeRow =
      store.userLanguages.find((row) => row.is_active) ??
      store.userLanguages[0];
    const langRow =
      store.languages.find((lang) => lang.id === activeRow.language_id) ??
      store.languages[0];

    return {
      profile: { ...store.profile },
      activeLanguage: buildActiveLanguageContext(activeRow, langRow),
      languages: store.languages.map((lang) => ({ ...lang })),
    };
  }

  const supabase = await createClient();
  const [profileRes, languagesRes, userLangsRes] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase
      .from("languages")
      .select("id, code, name, native_name, is_rtl, default_tts_voice, created_at")
      .order("id", { ascending: true }),
    supabase
      .from("user_languages")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  const languages = (languagesRes.data ?? []) as LanguageRow[];
  const defaultLanguage =
    languages.find((l) => l.code === "en") ?? languages[0];

  if (!defaultLanguage) {
    throw new Error(
      "Catálogo de idiomas vacío. Ejecuta la migración supabase/migrations/0001_initial_schema.sql."
    );
  }

  let profile = profileRes.data as ProfileRow | null;
  if (!profile) {
    const { data: createdProfile, error: profileInsertErr } = await supabase
      .from("profiles")
      .upsert(
        {
          id: userId,
          name: "Estudiante",
          native_language_code: "es",
          preferred_tts_voice: defaultLanguage.default_tts_voice,
          theme: "light",
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (profileInsertErr || !createdProfile) {
      throw new Error(
        `No se pudo inicializar el perfil del usuario: ${profileInsertErr?.message ?? "desconocido"}`
      );
    }
    profile = createdProfile as ProfileRow;
  }

  const userLanguages = (userLangsRes.data ?? []) as UserLanguageRow[];
  let activeRow = userLanguages.find((row) => row.is_active) ?? userLanguages[0];

  if (!activeRow) {
    const { data: insertedUserLang, error: ulErr } = await supabase
      .from("user_languages")
      .insert({
        user_id: userId,
        language_id: defaultLanguage.id,
        level: "B1",
        daily_goal_minutes: 20,
        streak_days: 0,
        is_active: true,
      })
      .select("*")
      .single();

    if (ulErr || !insertedUserLang) {
      throw new Error(
        `No se pudo inicializar el idioma activo: ${ulErr?.message ?? "desconocido"}`
      );
    }
    activeRow = insertedUserLang as UserLanguageRow;
  } else if (!activeRow.is_active) {
    const { data: activated } = await supabase
      .from("user_languages")
      .update({ is_active: true })
      .eq("id", activeRow.id)
      .select("*")
      .single();
    if (activated) {
      activeRow = activated as UserLanguageRow;
    }
  }

  const matchedLanguage =
    languages.find((l) => l.id === activeRow.language_id) ?? defaultLanguage;

  return {
    profile,
    activeLanguage: buildActiveLanguageContext(activeRow, matchedLanguage),
    languages,
  };
}

export async function getShellInitialData(): Promise<ShellInitialData | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const { profile, activeLanguage } = await getProfileAndActiveLanguage(user.id);
  const dueCount = await countDueReviewCards(user.id, activeLanguage.languageId);

  return {
    user: {
      ...user,
      name: profile.name.trim() || user.name,
    },
    profile,
    activeLanguage,
    dueCount,
    streakDays: activeLanguage.streakDays,
    theme: profile.theme,
    isDemoMode: user.isDemo,
  };
}

export async function updateSettings(
  userId: string,
  input: UpdateSettingsInput
): Promise<{ profile: ProfileRow; activeLanguage: ActiveLanguageContext }> {
  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const nowIso = new Date().toISOString();

    const targetLang =
      input.targetLanguageCode !== undefined
        ? store.languages.find((lang) => lang.code === input.targetLanguageCode)
        : undefined;
    if (input.targetLanguageCode !== undefined && !targetLang) {
      throw new Error("Idioma objetivo no soportado.");
    }

    if (input.name !== undefined) store.profile.name = input.name.trim();
    if (input.nativeLanguageCode !== undefined) {
      store.profile.native_language_code = input.nativeLanguageCode;
    }
    if (input.preferredTtsVoice !== undefined) {
      store.profile.preferred_tts_voice = input.preferredTtsVoice;
    }
    if (input.theme !== undefined) {
      store.profile.theme = input.theme;
    }
    if (input.timezone !== undefined) {
      store.profile.timezone = normalizeTimeZone(input.timezone);
    }
    store.profile.updated_at = nowIso;

    let activeRow =
      store.userLanguages.find((row) => row.is_active) ??
      store.userLanguages[0];

    const hasReadingRangeUpdate =
      input.readingLevelMin !== undefined || input.readingLevelMax !== undefined;
    const normalizedRange = hasReadingRangeUpdate
      ? normalizeReadingRange(input.readingLevelMin, input.readingLevelMax)
      : undefined;

    if (targetLang) {
      for (const row of store.userLanguages) {
        row.is_active = false;
      }
      let targetRow = store.userLanguages.find(
        (row) => row.language_id === targetLang.id
      );
      if (!targetRow) {
        targetRow = {
          id: crypto.randomUUID(),
          user_id: userId,
          language_id: targetLang.id,
          level: input.level ?? activeRow.level,
          reading_level_min: normalizedRange ? normalizedRange.min : null,
          reading_level_max: normalizedRange ? normalizedRange.max : null,
          daily_goal_minutes:
            input.dailyGoalMinutes ?? activeRow.daily_goal_minutes,
          streak_days: 0,
          is_active: true,
          created_at: nowIso,
          updated_at: nowIso,
        };
        store.userLanguages.push(targetRow);
      } else {
        targetRow.is_active = true;
        targetRow.updated_at = nowIso;
      }
      activeRow = targetRow;
    }

    if (input.level !== undefined) {
      activeRow.level = input.level;
      activeRow.updated_at = nowIso;
    }
    if (hasReadingRangeUpdate) {
      activeRow.reading_level_min = normalizedRange ? normalizedRange.min : null;
      activeRow.reading_level_max = normalizedRange ? normalizedRange.max : null;
      activeRow.updated_at = nowIso;
    }
    if (input.dailyGoalMinutes !== undefined) {
      activeRow.daily_goal_minutes = input.dailyGoalMinutes;
      activeRow.updated_at = nowIso;
    }

    const activeLangRow =
      store.languages.find((l) => l.id === activeRow.language_id) ??
      store.languages[0];

    return {
      profile: { ...store.profile },
      activeLanguage: buildActiveLanguageContext(activeRow, activeLangRow),
    };
  }

  const supabase = await createClient();
  const profilePatch: Partial<ProfileRow> = {};
  if (input.name !== undefined) profilePatch.name = input.name.trim();
  if (input.nativeLanguageCode !== undefined) {
    profilePatch.native_language_code = input.nativeLanguageCode;
  }
  if (input.preferredTtsVoice !== undefined) {
    profilePatch.preferred_tts_voice = input.preferredTtsVoice;
  }
  if (input.theme !== undefined) {
    profilePatch.theme = input.theme;
  }
  if (input.timezone !== undefined) {
    profilePatch.timezone = normalizeTimeZone(input.timezone);
  }

  if (Object.keys(profilePatch).length > 0) {
    const { error: profileError } = await supabase
      .from("profiles")
      .update(profilePatch)
      .eq("id", userId);
    if (profileError) {
      throw new Error(`Error al actualizar perfil: ${profileError.message}`);
    }
  }

  const hasReadingRangeUpdate =
    input.readingLevelMin !== undefined || input.readingLevelMax !== undefined;
  const normalizedRange = hasReadingRangeUpdate
    ? normalizeReadingRange(input.readingLevelMin, input.readingLevelMax)
    : undefined;

  const needsLanguageUpdate =
    input.targetLanguageCode !== undefined ||
    input.level !== undefined ||
    hasReadingRangeUpdate ||
    input.dailyGoalMinutes !== undefined;

  if (needsLanguageUpdate) {
    const current = await getProfileAndActiveLanguage(userId);
    const targetLang = input.targetLanguageCode
      ? current.languages.find((l) => l.code === input.targetLanguageCode)
      : current.languages.find((l) => l.id === current.activeLanguage.languageId);

    if (!targetLang) {
      throw new Error("Idioma objetivo no soportado.");
    }

    const isSwitching = targetLang.id !== current.activeLanguage.languageId;
    if (isSwitching) {
      // Must deactivate current active row first due to uniq_user_active_language
      const { error: deactivateError } = await supabase
        .from("user_languages")
        .update({ is_active: false })
        .eq("user_id", userId)
        .eq("is_active", true);
      if (deactivateError) {
        throw new Error(
          `Error al cambiar idioma activo: ${deactivateError.message}`
        );
      }

      const { data: existingTarget } = await supabase
        .from("user_languages")
        .select("*")
        .eq("user_id", userId)
        .eq("language_id", targetLang.id)
        .maybeSingle();

      if (existingTarget) {
        const { error: activateError } = await supabase
          .from("user_languages")
          .update({
            is_active: true,
            ...(input.level !== undefined ? { level: input.level } : {}),
            ...(hasReadingRangeUpdate
              ? {
                  reading_level_min: normalizedRange ? normalizedRange.min : null,
                  reading_level_max: normalizedRange ? normalizedRange.max : null,
                }
              : {}),
            ...(input.dailyGoalMinutes !== undefined
              ? { daily_goal_minutes: input.dailyGoalMinutes }
              : {}),
          })
          .eq("id", (existingTarget as UserLanguageRow).id);
        if (activateError) {
          throw new Error(
            `Error al activar idioma objetivo: ${activateError.message}`
          );
        }
      } else {
        const { error: insertLangError } = await supabase
          .from("user_languages")
          .insert({
            user_id: userId,
            language_id: targetLang.id,
            level: input.level ?? current.activeLanguage.level,
            reading_level_min: normalizedRange ? normalizedRange.min : null,
            reading_level_max: normalizedRange ? normalizedRange.max : null,
            daily_goal_minutes:
              input.dailyGoalMinutes ?? current.activeLanguage.dailyGoalMinutes,
            streak_days: 0,
            is_active: true,
          });
        if (insertLangError) {
          throw new Error(
            `Error al crear configuración del idioma: ${insertLangError.message}`
          );
        }
      }
    } else {
      const langPatch: Partial<UserLanguageRow> = {};
      if (input.level !== undefined) langPatch.level = input.level;
      if (hasReadingRangeUpdate) {
        langPatch.reading_level_min = normalizedRange ? normalizedRange.min : null;
        langPatch.reading_level_max = normalizedRange ? normalizedRange.max : null;
      }
      if (input.dailyGoalMinutes !== undefined) {
        langPatch.daily_goal_minutes = input.dailyGoalMinutes;
      }
      if (Object.keys(langPatch).length > 0) {
        const { error: updateLangError } = await supabase
          .from("user_languages")
          .update(langPatch)
          .eq("id", current.activeLanguage.userLanguageId);
        if (updateLangError) {
          throw new Error(
            `Error al actualizar preferencias de idioma: ${updateLangError.message}`
          );
        }
      }
    }
  }

  const refreshed = await getProfileAndActiveLanguage(userId);
  return {
    profile: refreshed.profile,
    activeLanguage: refreshed.activeLanguage,
  };
}
