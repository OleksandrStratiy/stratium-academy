window.App = window.App || {};

window.App.teacherAssignmentStore = (function () {
  "use strict";

  function create(deps) {
    const { supa } = deps;
    let cachedUserId = null;
    let cachedUserIdPromise = null;

    async function getCurrentUserId() {
      if (!supa) return null;
      if (cachedUserId) return cachedUserId;
      if (cachedUserIdPromise) return cachedUserIdPromise;

      cachedUserIdPromise = (async () => {
        const { data: { user }, error } = await supa.auth.getUser();
        if (error) throw error;
        cachedUserId = user?.id || null;
        cachedUserIdPromise = null;
        return cachedUserId;
      })();

      try {
        return await cachedUserIdPromise;
      } catch (err) {
        cachedUserIdPromise = null;
        throw err;
      }
    }

    function normalizeTaskRow(row) {
      return {
        id: row.id,
        title: row.title || "Без назви",
        description: row.description || "",
        source: row.source || "teacher",
        solution_format: row.solution_format || "text",
        starter_code: row.starter_code || "",
        max_score: Number(row.max_score || 12),
        subject: row.subject || "",
        category: row.category || "",
        difficulty: row.difficulty || "",
        author_id: row.author_id || null,
        is_public: !!row.is_public,
        is_active: row.is_active !== false,
        created_at: row.created_at || null,
        updated_at: row.updated_at || null
      };
    }

function normalizeAssignmentRow(row) {
  return {
    id: row.id,
    task_bank_id: row.task_bank_id,
    teacher_id: row.teacher_id,
    target_type: row.target_type || "class",
    class_code: row.class_code || "",
    student_id: row.student_id || null,
    title_snapshot: row.title_snapshot || "Без назви",
    description_snapshot: row.description_snapshot || "",
    check_mode_snapshot: row.check_mode_snapshot || "manual",
    solution_format_snapshot: row.solution_format_snapshot || "text",
    starter_code_snapshot: row.starter_code_snapshot || "",
    max_score_snapshot: Number(row.max_score_snapshot || 12),
    note_for_student: row.note_for_student || "",
    due_at: row.due_at || null,
    status: row.status || "active",
    teacher_score: row.teacher_score ?? null,
    teacher_comment: row.teacher_comment || "",
    allow_late_submission: row.allow_late_submission !== false,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
    hidden_for_students: Array.isArray(row.hidden_for_students) ? row.hidden_for_students : [],
  };
}

    function normalizeSubmissionRow(row, studentMap = {}) {
      const studentId = row.student_id || null;
      const studentMeta = studentId ? (studentMap[studentId] || null) : null;

      return {
        id: row.id,
        assignment_id: row.assignment_id,
        student_id: studentId,
        submission_text: row.submission_text || "",
        file_url: row.file_url || "",
        file_name: row.file_name || "",
        status: row.status || "submitted",
        submitted_at: row.submitted_at || row.created_at || null,
        reviewed_at: row.reviewed_at || null,
        teacher_comment: row.teacher_comment || "",
        points: row.points ?? null,
        created_at: row.created_at || null,
        updated_at: row.updated_at || null,
        student_name: studentMeta?.full_name || studentMeta?.name || row.student_name || "Учень",
        student_email: row.student_email || ""
      };
    }

    async function fetchTeacherClasses() {
      if (!supa) return [];
      const userId = await getCurrentUserId();
      if (!userId) return [];

      const { data, error } = await supa
        .from("classes")
        .select("code, name")
        .eq("teacher_id", userId)
        .order("updated_at", { ascending: false });

      if (error) throw error;
      return data || [];
    }

    async function fetchStudentsByClass(classCode) {
      if (!supa || !classCode) return [];

      const { data, error } = await supa
        .from("profiles")
        .select("id, full_name, class_code, role")
        .eq("role", "student")
        .eq("class_code", classCode)
        .order("full_name", { ascending: true });

      if (error) throw error;
      return data || [];
    }

    async function fetchTaskBank() {
      if (!supa) return [];
      const userId = await getCurrentUserId();
      if (!userId) return [];

      const { data, error } = await supa
        .from("task_bank")
        .select("*")
        // ВИПРАВЛЕНО: додано подвійні лапки навколо ${userId}
        .or(`author_id.eq."${userId}",is_public.eq.true`)
        .eq("is_active", true)
        .order("updated_at", { ascending: false });

      if (error) throw error;
      return (data || []).map(normalizeTaskRow);
    }

    async function createTaskBankItem(payload) {
      if (!supa) throw new Error("Supabase не підключено");
      const userId = await getCurrentUserId();
      if (!userId) throw new Error("Користувача не знайдено");

      const row = {
        title: String(payload.title || "").trim(),
        description: String(payload.description || "").trim(),
        source: payload.source || "teacher",
        solution_format: payload.solutionFormat || "text",
        starter_code: payload.starterCode || "",
        max_score: Math.max(1, Number(payload.maxScore || 12)),
        subject: payload.subject || "",
        category: payload.category || "",
        difficulty: payload.difficulty || "",
        author_id: userId,
        is_public: !!payload.isPublic,
        is_active: true,
        updated_at: new Date().toISOString()
      };

      if (!row.title) throw new Error("Укажи назву завдання");
      if (!row.description) throw new Error("Укажи умову завдання");

      const { data, error } = await supa
        .from("task_bank")
        .insert(row)
        .select("*")
        .single();

      if (error) throw error;
      return normalizeTaskRow(data);
    }

    async function updateTaskBankItem(taskId, payload) {
  if (!supa) throw new Error("Supabase не підключено");
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Користувача не знайдено");
  if (!taskId) throw new Error("Не знайдено завдання для редагування");

  const row = {
    title: String(payload.title || "").trim(),
    description: String(payload.description || "").trim(),
    source: payload.source || "teacher",
    solution_format: payload.solutionFormat || "text",
    starter_code: payload.starterCode || "",
    max_score: Math.max(1, Number(payload.maxScore || 12)),
    subject: payload.subject || "",
    category: payload.category || "",
    difficulty: payload.difficulty || "",
    is_public: !!payload.isPublic,
    updated_at: new Date().toISOString()
  };

  if (!row.title) throw new Error("Укажи назву завдання");
  if (!row.description) throw new Error("Укажи умову завдання");

  const { data, error } = await supa
    .from("task_bank")
    .update(row)
    .eq("id", taskId)
    .eq("author_id", userId)
    .select("*")
    .single();

  if (error) throw error;
  if (!data) throw new Error("Не вдалося оновити завдання");

  return normalizeTaskRow(data);
}

    async function archiveTaskBankItem(taskId) {
      if (!supa) throw new Error("Supabase не підключено");
      const userId = await getCurrentUserId();
      if (!userId) throw new Error("Користувача не знайдено");
      if (!taskId) throw new Error("Не знайдено завдання для видалення");

      const { data, error } = await supa
        .from("task_bank")
        .update({
          is_active: false,
          updated_at: new Date().toISOString()
        })
        .eq("id", taskId)
        .eq("author_id", userId)
        .select("id")
        .single();

      if (error) throw error;
      if (!data) throw new Error("Не вдалося видалити завдання");

      return true;
    }

    async function fetchAssignments() {
      if (!supa) return [];
      const userId = await getCurrentUserId();
      if (!userId) return [];

      const { data, error } = await supa
        .from("assignments")
        .select("*")
        .eq("teacher_id", userId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return (data || []).map(normalizeAssignmentRow);
    }

async function fetchAssignmentsForStudent(studentId, classCode) {
  if (!supa) return [];
  const userId = await getCurrentUserId();
  if (!userId) return [];
  if (!studentId || !classCode) return [];

  const { data, error } = await supa
    .from("assignments")
    .select("*")
    .eq("teacher_id", userId)
    .eq("class_code", classCode)
    .or(`student_id.eq."${studentId}",and(target_type.eq.class,class_code.eq."${classCode}")`)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return (data || [])
    .map(normalizeAssignmentRow)
    .filter((item) => {
      const hidden = Array.isArray(item.hidden_for_students) ? item.hidden_for_students : [];
      return !hidden.includes(String(studentId));
    });
}

    async function fetchSubmissionsByAssignmentIds(assignmentIds = []) {
      if (!supa) return [];
      const userId = await getCurrentUserId();
      if (!userId) return [];

      const ids = Array.from(
        new Set(
          (assignmentIds || [])
            .map((id) => String(id || "").trim())
            .filter(Boolean)
        )
      );

      if (!ids.length) return [];

      const { data, error } = await supa
        .from("assignment_submissions")
        .select("*")
        .in("assignment_id", ids)
        .order("submitted_at", { ascending: false });

      if (error) throw error;

      const studentIds = Array.from(
        new Set((data || []).map((row) => row.student_id).filter(Boolean))
      );

      let studentMap = {};

      if (studentIds.length) {
        const { data: students, error: studentsError } = await supa
          .from("profiles")
          .select("id, full_name, class_code")
          .in("id", studentIds);

        if (studentsError) throw studentsError;

        studentMap = Object.fromEntries(
          (students || []).map((student) => [student.id, student])
        );
      }

      return (data || []).map((row) => normalizeSubmissionRow(row, studentMap));
    }

async function createAssignment(payload) {
  if (!supa) throw new Error("Supabase не підключено");
  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Користувача не знайдено");

  const task = payload.task;
  if (!task?.id) throw new Error("Спочатку вибери завдання з бази");

  const targetType = payload.targetType || "class";
  const classCode = String(payload.classCode || "").trim();
  const studentId = targetType === "student" ? String(payload.studentId || "").trim() : null;

  if (!classCode) throw new Error("Спочатку вибери клас");
  if (targetType === "student" && !studentId) {
    throw new Error("Спочатку вибери учня");
  }

const rawStarterCode = String(task.starter_code || "").trim();
const rawFormat = String(task.solution_format || "text");

const isAutoTask = rawStarterCode.startsWith("auto|");
const isLegacyAutoModule =
  rawStarterCode.startsWith("__AUTO_MODULE__|") ||
  rawFormat.startsWith("auto_module|");

const isAutoAssignment = isAutoTask || isLegacyAutoModule;

const row = {
  task_bank_id: task.id,
  teacher_id: userId,
  target_type: targetType,
  class_code: classCode,
  student_id: studentId || null,
  title_snapshot: task.title || "Без назви",
  description_snapshot: task.description || "",
  check_mode_snapshot: isAutoAssignment ? "auto" : "manual",
  solution_format_snapshot: isLegacyAutoModule ? "auto_module" : rawFormat,
  starter_code_snapshot:
    rawStarterCode ||
    (rawFormat.startsWith("auto_module|") ? rawFormat : ""),
  max_score_snapshot: Math.max(1, Number(task.max_score || 12)),
  note_for_student: String(payload.noteForStudent || "").trim(),
  due_at: payload.dueAt || null,
  status: "active",
  allow_late_submission: payload.allowLateSubmission !== false,
  updated_at: new Date().toISOString(),
  hidden_for_students: []
};

  const { data, error } = await supa
    .from("assignments")
    .insert(row)
    .select("*")
    .single();

  if (error) throw error;
  return normalizeAssignmentRow(data);
}

    async function deleteAssignment(assignmentId) {
      if (!supa) throw new Error("Supabase не підключено");
      const userId = await getCurrentUserId();
      if (!userId) throw new Error("Користувача не знайдено");
      if (!assignmentId) throw new Error("Не знайдено призначене завдання");

      const { error } = await supa
        .from("assignments")
        .delete()
        .eq("id", assignmentId)
        .eq("teacher_id", userId);

      if (error) throw error;
      return true;
    }
async function removeAssignmentForStudent(assignmentId, studentId) {
  if (!supa) throw new Error("Supabase не підключено");

  const userId = await getCurrentUserId();
  if (!userId) throw new Error("Користувача не знайдено");
  if (!assignmentId) throw new Error("Не знайдено завдання");
  if (!studentId) throw new Error("Не знайдено учня");

  const { data: assignment, error: fetchError } = await supa
    .from("assignments")
    .select("*")
    .eq("id", assignmentId)
    .eq("teacher_id", userId)
    .single();

  if (fetchError) throw fetchError;
  if (!assignment) throw new Error("Завдання не знайдено");

  const safeStudentId = String(studentId);

  // Якщо завдання було видане персонально цьому учню — видаляємо сам запис
  if (
    String(assignment.target_type || "") === "student" &&
    String(assignment.student_id || "") === safeStudentId
  ) {
    const { error: deleteSubsError } = await supa
      .from("assignment_submissions")
      .delete()
      .eq("assignment_id", assignmentId)
      .eq("student_id", safeStudentId);

    if (deleteSubsError) throw deleteSubsError;

    const { error: deleteAssignmentError } = await supa
      .from("assignments")
      .delete()
      .eq("id", assignmentId)
      .eq("teacher_id", userId);

    if (deleteAssignmentError) throw deleteAssignmentError;

    return {
      mode: "deleted",
      assignmentId,
      studentId: safeStudentId
    };
  }

  // Якщо завдання було видане всьому класу — просто ховаємо його для одного учня
  const prevHidden = Array.isArray(assignment.hidden_for_students)
    ? assignment.hidden_for_students.map(String)
    : [];

  const nextHidden = Array.from(new Set([...prevHidden, safeStudentId]));

  const { data: updatedRow, error: updateError } = await supa
    .from("assignments")
    .update({
      hidden_for_students: nextHidden,
      updated_at: new Date().toISOString()
    })
    .eq("id", assignmentId)
    .eq("teacher_id", userId)
    .select("*")
    .single();

  if (updateError) throw updateError;

  // Якщо вже була здача цього учня — прибираємо і її
  const { error: deleteSubError } = await supa
    .from("assignment_submissions")
    .delete()
    .eq("assignment_id", assignmentId)
    .eq("student_id", safeStudentId);

  if (deleteSubError) throw deleteSubError;

  return {
    mode: "hidden",
    studentId: safeStudentId,
    assignment: normalizeAssignmentRow(updatedRow)
  };
}

    async function updateAssignment(assignmentId, patch) {
      if (!supa) throw new Error("Supabase не підключено");
      const userId = await getCurrentUserId();
      if (!userId) throw new Error("Користувача не знайдено");
      if (!assignmentId) throw new Error("Не знайдено призначене завдання");

      const safePatch = {
        ...patch,
        updated_at: new Date().toISOString()
      };

      const { data, error } = await supa
        .from("assignments")
        .update(safePatch)
        .eq("id", assignmentId)
        .eq("teacher_id", userId)
        .select("*")
        .single();

      if (error) throw error;
      return normalizeAssignmentRow(data);
    }

    async function reviewSubmission(submissionId, patch = {}) {
      if (!supa) throw new Error("Supabase не підключено");
      const userId = await getCurrentUserId();
      if (!userId) throw new Error("Користувача не знайдено");
      if (!submissionId) throw new Error("Не знайдено здачу для перевірки");

      const safePatch = {
        ...patch,
        updated_at: new Date().toISOString()
      };

      const { data, error } = await supa
        .from("assignment_submissions")
        .update(safePatch)
        .eq("id", submissionId)
        .select("*")
        .single();

      if (error) throw error;

      const studentId = data?.student_id || null;
      let studentMap = {};

      if (studentId) {
        const { data: studentRow } = await supa
          .from("profiles")
          .select("id, full_name, class_code")
          .eq("id", studentId)
          .maybeSingle();

        if (studentRow?.id) {
          studentMap[studentRow.id] = studentRow;
        }
      }

      return normalizeSubmissionRow(data, studentMap);
    }

// =====================================================
    // НОВЕ: завдання на модуль і спрощена робота з базою
    // =====================================================

    /**
     * Завдання «закрий ядро модуля».
     * Не дублює курс окремою задачею — посилається на модуль.
     */
    async function createModuleAssignment(payload) {
      if (!supa) throw new Error("Supabase не підключено");
      const userId = await getCurrentUserId();
      if (!userId) throw new Error("Користувача не знайдено");

      const classCode = String(payload.classCode || "").trim();
      if (!classCode) throw new Error("Спочатку вибери клас");

      const targetType = payload.targetType || "class";
      const studentId = targetType === "student"
        ? String(payload.studentId || "").trim()
        : null;

      if (targetType === "student" && !studentId) {
        throw new Error("Спочатку вибери учня");
      }

      const coreTotal = Math.max(0, Number(payload.coreTotal || 0));

      const row = {
        task_bank_id: null,
        teacher_id: userId,
        target_type: targetType,
        class_code: classCode,
        student_id: studentId,

        title_snapshot: payload.moduleTitle || "Модуль курсу",
        description_snapshot:
          `Закрий обовʼязкові завдання модуля «${payload.moduleTitle || ""}» ` +
          `(${coreTotal} ${coreTotal === 1 ? "задача" : "задач"}).`,

        check_mode_snapshot: "auto",
        solution_format_snapshot: "auto_module",
        starter_code_snapshot: `auto|${payload.courseId}|${payload.moduleId}|*`,
        max_score_snapshot: 12,

        auto_mode: "module",
        auto_course_id: payload.courseId,
        auto_module_id: payload.moduleId,
        auto_task_id: null,
        auto_core_total: coreTotal,

        note_for_student: String(payload.note || "").trim(),
        due_at: payload.dueAt || null,
        status: "active",
        allow_late_submission: payload.allowLateSubmission !== false,
        updated_at: new Date().toISOString(),
        hidden_for_students: []
      };

      const { data, error } = await supa
        .from("assignments")
        .insert(row)
        .select("*")
        .single();

      if (error) throw error;
      return normalizeAssignmentRow(data);
    }

    /** Ручне завдання: з готової бази або з власної */
    async function createManualAssignment(payload) {
      if (!supa) throw new Error("Supabase не підключено");
      const userId = await getCurrentUserId();
      if (!userId) throw new Error("Користувача не знайдено");

      const classCode = String(payload.classCode || "").trim();
      if (!classCode) throw new Error("Спочатку вибери клас");

      const targetType = payload.targetType || "class";
      const studentId = targetType === "student"
        ? String(payload.studentId || "").trim()
        : null;

      if (targetType === "student" && !studentId) {
        throw new Error("Спочатку вибери учня");
      }

      const row = {
        task_bank_id: payload.taskBankId || null,
        teacher_id: userId,
        target_type: targetType,
        class_code: classCode,
        student_id: studentId,
        title_snapshot: payload.title || "Без назви",
        description_snapshot: payload.description || "",
        check_mode_snapshot: "manual",
        solution_format_snapshot: payload.solutionFormat || "text",
        starter_code_snapshot: "",
        max_score_snapshot: Math.max(1, Number(payload.maxScore || 12)),
        auto_mode: null,
        note_for_student: String(payload.note || "").trim(),
        due_at: payload.dueAt || null,
        status: "active",
        allow_late_submission: payload.allowLateSubmission !== false,
        updated_at: new Date().toISOString(),
        hidden_for_students: []
      };

      const { data, error } = await supa
        .from("assignments")
        .insert(row)
        .select("*")
        .single();

      if (error) throw error;
      return normalizeAssignmentRow(data);
    }

    // Короткі назви для роботи з власною базою
    const createTask = (payload) => createTaskBankItem(payload);
    const updateTask = (id, payload) => updateTaskBankItem(id, payload);
    const deleteTask = (id) => archiveTaskBankItem(id);

return {
  createModuleAssignment,
  createManualAssignment,
  createTask,
  updateTask,
  deleteTask,
  getCurrentUserId,
  fetchTeacherClasses,
  fetchStudentsByClass,
  fetchTaskBank,
  createTaskBankItem,
  updateTaskBankItem,
  archiveTaskBankItem,
  fetchAssignments,
  fetchAssignmentsForStudent,
  fetchSubmissionsByAssignmentIds,
  createAssignment,
  deleteAssignment,
  updateAssignment,
  reviewSubmission,
  removeAssignmentForStudent,
};
  }

  return { create };
})();
