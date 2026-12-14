window.App = window.App || {};

/**
 * teacher-classes-store.js — робота з базою (версія 4)
 *
 * Нове:
 *  • focus_module    — модуль, на якому зараз сфокусований клас
 *  • core_override   — перевизначене вчителем ядро модулів
 *  • fetchStudentsForClasses() — один запит замість N
 */
window.App.teacherClassesStore = (function () {
  "use strict";

  const CLASS_FIELDS = `
    code, name, school_name,
    show_class_in_global, show_school_in_global, show_school_in_class,
    module_access, task_access, core_override, focus_module,
    updated_at
  `;

  function create(deps) {
    const { supa } = deps;

    async function getCurrentUserId() {
      if (!supa) return null;
      const { data: { user } } = await supa.auth.getUser();
      return user?.id || null;
    }

    function normalizeClassRow(row) {
      return {
        code: row.code,
        name: row.name || row.code,
        school_name: row.school_name || "",
        show_class_in_global: !!row.show_class_in_global,
        show_school_in_global: !!row.show_school_in_global,
        show_school_in_class: !!row.show_school_in_class,
        module_access: row.module_access || {},
        task_access: row.task_access || {},
        core_override: row.core_override || {},
        focus_module: row.focus_module || null,
        updated_at: row.updated_at || null,
        student_count: Number(row.student_count || 0)
      };
    }

    function generateClassCode() {
      const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
      const prefix =
        letters[Math.floor(Math.random() * letters.length)] +
        letters[Math.floor(Math.random() * letters.length)];
      const numbers = Math.floor(100 + Math.random() * 900);
      return `${prefix}-${numbers}`;
    }

    // =====================================================
    // КЛАСИ
    // =====================================================

    async function fetchTeacherClasses() {
      if (!supa) return [];

      const userId = await getCurrentUserId();
      if (!userId) return [];

      const { data, error } = await supa
        .from("classes")
        .select(CLASS_FIELDS)
        .eq("teacher_id", userId)
        .order("name", { ascending: true });

      if (error) throw error;

      const classes = (data || []).map(normalizeClassRow);
      const codes = classes.map((c) => c.code).filter(Boolean);
      if (!codes.length) return classes;

      const { data: students, error: studentsError } = await supa
        .from("profiles")
        .select("class_code")
        .eq("role", "student")
        .in("class_code", codes);

      if (studentsError) throw studentsError;

      const counts = {};
      (students || []).forEach((s) => {
        const code = String(s.class_code || "").trim();
        if (code) counts[code] = (counts[code] || 0) + 1;
      });

      return classes.map((c) => ({ ...c, student_count: counts[c.code] || 0 }));
    }

    async function createClassRecord(payload, existingClasses = []) {
      const userId = await getCurrentUserId();
      if (!userId || !supa) throw new Error("Teacher not found");

      let code = generateClassCode();
      while (existingClasses.some((c) => c.code === code)) {
        code = generateClassCode();
      }

      const { data, error } = await supa
        .from("classes")
        .insert({
          code,
          name: payload.name,
          school_name: payload.schoolName || null,
          teacher_id: userId,
          show_class_in_global: !!payload.showClassInGlobal,
          show_school_in_global: !!payload.showSchoolInGlobal,
          show_school_in_class: !!payload.showSchoolInClass,
          updated_at: new Date().toISOString(),
          module_access: {},
          task_access: {},
          core_override: {},
          focus_module: null
        })
        .select(CLASS_FIELDS)
        .single();

      if (error) throw error;
      return normalizeClassRow(data);
    }

    async function updateClassRecord(code, patch) {
      const userId = await getCurrentUserId();
      if (!userId || !supa) throw new Error("Teacher not found");

      const { error } = await supa
        .from("classes")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("code", code)
        .eq("teacher_id", userId);

      if (error) throw error;
    }

    async function deleteClassRecord(code) {
      const userId = await getCurrentUserId();
      if (!userId || !supa) throw new Error("Teacher not found");

      const { error } = await supa
        .from("classes")
        .delete()
        .eq("code", code)
        .eq("teacher_id", userId);

      if (error) throw error;
    }

    // =====================================================
    // ФОКУС УРОКУ
    // =====================================================

    /** Ставить (або знімає, якщо moduleId = null) фокус для кількох класів */
    async function setFocusModule(classCodes, moduleId) {
      const userId = await getCurrentUserId();
      if (!userId || !supa) throw new Error("Teacher not found");

      const codes = Array.isArray(classCodes) ? classCodes : [classCodes];
      if (!codes.length) return;

      const { error } = await supa
        .from("classes")
        .update({
          focus_module: moduleId || null,
          updated_at: new Date().toISOString()
        })
        .in("code", codes)
        .eq("teacher_id", userId);

      if (error) throw error;
    }

    /** Перевизначає ядро модуля для класу */
    async function setCoreOverride(classCode, moduleId, taskIds) {
      const userId = await getCurrentUserId();
      if (!userId || !supa) throw new Error("Teacher not found");

      const { data, error: readError } = await supa
        .from("classes")
        .select("core_override")
        .eq("code", classCode)
        .eq("teacher_id", userId)
        .maybeSingle();

      if (readError) throw readError;

      const map = data?.core_override || {};

      if (Array.isArray(taskIds) && taskIds.length) {
        map[moduleId] = taskIds;
      } else {
        delete map[moduleId];
      }

      await updateClassRecord(classCode, { core_override: map });
      return map;
    }

    /** Стартовий рівень класу (1 Junior, 2 Middle, 3 Senior) */
    async function setStartLevel(classCode, level) {
      const userId = await getCurrentUserId();
      if (!userId || !supa) throw new Error("Teacher not found");

      const { data, error } = await supa
        .from("classes")
        .select("core_override")
        .eq("code", classCode)
        .eq("teacher_id", userId)
        .maybeSingle();

      if (error) throw error;

      const map = data?.core_override || {};
      const key = window.App.levels.CLASS_KEY;

      if (Number(level) > 1) map[key] = Number(level);
      else delete map[key];

      await updateClassRecord(classCode, { core_override: map });
      return map;
    }

    // =====================================================
    // УЧНІ
    // =====================================================

    async function fetchStudents(classCode) {
      if (!supa) return [];

      const { data, error } = await supa
        .from("profiles")
        .select("id, full_name, progress, updated_at, class_code, role")
        .eq("role", "student")
        .eq("class_code", classCode);

      if (error) throw error;
      return data || [];
    }

    /** Один запит на всі класи — потрібно для списку з підрахунком боргів */
    async function fetchStudentsForClasses(classCodes) {
      if (!supa || !classCodes?.length) return [];

      const { data, error } = await supa
        .from("profiles")
        .select("id, full_name, progress, updated_at, class_code, role")
        .eq("role", "student")
        .in("class_code", classCodes);

      if (error) throw error;
      return data || [];
    }

    /**
     * Помітки про підозрілий прогрес — їх ставить сервер,
     * коли XP не сходиться з кількістю виконаних задач.
     */
    async function fetchProgressAlerts(classCode) {
      if (!supa || !classCode) return [];

      const { data, error } = await supa
        .from("progress_alerts")
        .select("id, student_id, reason, details, created_at, seen")
        .eq("class_code", classCode)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) {
        // таблиці може ще не бути — це не привід ламати кабінет
        console.info("progress_alerts:", error.message);
        return [];
      }

      return data || [];
    }

    async function markAlertSeen(alertId) {
      if (!supa) return;
      await supa
        .from("progress_alerts")
        .update({ seen: true })
        .eq("id", alertId);
    }

    async function removeStudentFromClass(studentId) {
      if (!supa) throw new Error("Supabase unavailable");

      const { error } = await supa
        .from("profiles")
        .update({ class_code: null, updated_at: new Date().toISOString() })
        .eq("id", studentId);

      if (error) throw error;
    }

    async function saveStudentProgress(studentId, progress) {
      if (!supa) throw new Error("Supabase unavailable");

      const { error } = await supa
        .from("profiles")
        .update({ progress, updated_at: new Date().toISOString() })
        .eq("id", studentId);

      if (error) throw error;
    }

    return {
      getCurrentUserId,
      normalizeClassRow,
      fetchTeacherClasses,
      createClassRecord,
      updateClassRecord,
      deleteClassRecord,
      setFocusModule,
      setCoreOverride,
      setStartLevel,
      fetchStudents,
      fetchStudentsForClasses,
      fetchProgressAlerts,
      markAlertSeen,
      removeStudentFromClass,
      saveStudentProgress
    };
  }

  return { create };
})();
