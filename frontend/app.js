(() => {
  "use strict";

  const API = {
    listStudents: (page = 1, limit = 100) => `/students?page=${page}&limit=${limit}`,
    createStudent: "/CreateStudent",
    updateStudent: (id) => `/UpadateStudent/${encodeURIComponent(id)}`,
    deleteStudent: (id) => `/DeleteStudent/${encodeURIComponent(id)}`,
  };

  // Application state
  const state = {
    students: [],
    editingId: null,
    pendingDeleteStudent: null,
    isLoading: false,
    isSubmitting: false,
    isDeleting: false,
  };

  // DOM references
  const els = {
    statTotal: document.getElementById("stat-total"),
    statAvgGpa: document.getElementById("stat-avg-gpa"),
    statGradeA: document.getElementById("stat-grade-a"),

    form: document.getElementById("student-form"),
    formHeading: document.getElementById("form-heading"),
    editModeBadge: document.getElementById("edit-mode-badge"),
    cancelEditBtn: document.getElementById("cancel-edit-btn"),
    formAlert: document.getElementById("form-alert"),
    formAlertMessage: document.getElementById("form-alert-message"),
    formAlertClose: document.getElementById("form-alert-close"),

    inputId: document.getElementById("student-id"),
    inputName: document.getElementById("student-name"),
    inputAge: document.getElementById("student-age"),
    inputGpa: document.getElementById("student-gpa"),
    inputEmail: document.getElementById("student-email"),
    idHint: document.getElementById("id-hint"),
    gpaGradePreview: document.getElementById("gpa-grade-preview"),

    errorId: document.getElementById("error-id"),
    errorName: document.getElementById("error-name"),
    errorAge: document.getElementById("error-age"),
    errorGpa: document.getElementById("error-gpa"),
    errorEmail: document.getElementById("error-email"),

    resetFormBtn: document.getElementById("reset-form-btn"),
    submitBtn: document.getElementById("submit-btn"),
    submitSpinner: document.getElementById("submit-spinner"),
    submitBtnText: document.getElementById("submit-btn-text"),

    searchInput: document.getElementById("search-input"),
    gradeFilter: document.getElementById("grade-filter"),
    sortSelect: document.getElementById("sort-select"),
    refreshBtn: document.getElementById("refresh-btn"),
    refreshIcon: document.getElementById("refresh-icon"),
    filteredCountBadge: document.getElementById("filtered-count-badge"),

    tableAlert: document.getElementById("table-alert"),
    tableAlertMessage: document.getElementById("table-alert-message"),
    retryFetchBtn: document.getElementById("retry-fetch-btn"),
    tableLoading: document.getElementById("table-loading"),
    tableEmpty: document.getElementById("table-empty"),
    emptyTitle: document.getElementById("empty-title"),
    emptySubtitle: document.getElementById("empty-subtitle"),
    tableWrapper: document.getElementById("table-wrapper"),
    tbody: document.getElementById("students-tbody"),

    deleteModal: document.getElementById("delete-modal"),
    deleteModalMessage: document.getElementById("delete-modal-message"),
    deleteModalClose: document.getElementById("delete-modal-close"),
    deleteCancelBtn: document.getElementById("delete-cancel-btn"),
    deleteConfirmBtn: document.getElementById("delete-confirm-btn"),
    deleteSpinner: document.getElementById("delete-spinner"),
    deleteConfirmText: document.getElementById("delete-confirm-text"),

    toastContainer: document.getElementById("toast-container"),
  };

  // Match StudentResponse.grade logic in main.py
  function computeGrade(gpa) {
    const score = Number(gpa);
    if (Number.isNaN(score)) return "—";
    if (score >= 9.0) return "A";
    if (score >= 8.0) return "B";
    if (score >= 7.0) return "C";
    if (score >= 6.0) return "D";
    return "F";
  }

  // Parse FastAPI error payloads (string detail or 422 validation detail array)
  function extractErrorMessage(payload, fallback) {
    if (!payload) return fallback;
    if (typeof payload.detail === "string" && payload.detail.trim()) {
      return payload.detail;
    }
    if (Array.isArray(payload.detail) && payload.detail.length > 0) {
      return payload.detail
        .map((err) => {
          const loc = Array.isArray(err.loc)
            ? err.loc.filter((part) => part !== "body").join(".")
            : "";
          const msg = err.msg || "Invalid value";
          return loc ? `${loc}: ${msg}` : msg;
        })
        .join(" | ");
    }
    if (typeof payload.message === "string" && payload.message.trim()) {
      return payload.message;
    }
    return fallback;
  }

  async function requestJson(url, options = {}) {
    const response = await fetch(url, {
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      ...options,
    });

    const contentType = response.headers.get("content-type") || "";
    let data = null;

    if (contentType.includes("application/json")) {
      data = await response.json().catch(() => null);
    } else {
      const text = await response.text().catch(() => "");
      data = text ? { detail: text } : null;
    }

    if (!response.ok) {
      const fallback = `Request failed (${response.status} ${response.statusText})`;
      throw new Error(extractErrorMessage(data, fallback));
    }

    return data;
  }

  // Toast notifications
  function showToast(message, type = "success") {
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.setAttribute("role", "status");

    const msgSpan = document.createElement("span");
    msgSpan.className = "toast-msg";
    msgSpan.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close";
    closeBtn.setAttribute("aria-label", "Dismiss notification");
    closeBtn.textContent = "×";

    const dismiss = () => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    };

    closeBtn.addEventListener("click", dismiss);
    toast.appendChild(msgSpan);
    toast.appendChild(closeBtn);
    els.toastContainer.appendChild(toast);

    window.setTimeout(dismiss, 3600);
  }

  // Inline alerts
  function showFormAlert(message) {
    els.formAlertMessage.textContent = message;
    els.formAlert.classList.remove("hidden");
  }

  function hideFormAlert() {
    els.formAlert.classList.add("hidden");
    els.formAlertMessage.textContent = "";
  }

  function showTableAlert(message) {
    els.tableAlertMessage.textContent = message;
    els.tableAlert.classList.remove("hidden");
  }

  function hideTableAlert() {
    els.tableAlert.classList.add("hidden");
    els.tableAlertMessage.textContent = "";
  }

  // Field-level validation matching StudentCreate and StudentUpdate
  function clearFieldErrors() {
    const pairs = [
      [els.inputId, els.errorId],
      [els.inputName, els.errorName],
      [els.inputAge, els.errorAge],
      [els.inputGpa, els.errorGpa],
      [els.inputEmail, els.errorEmail],
    ];
    for (const [input, errEl] of pairs) {
      input.classList.remove("input-invalid");
      errEl.textContent = "";
    }
  }

  function setFieldError(input, errorEl, message) {
    input.classList.add("input-invalid");
    errorEl.textContent = message;
  }

  function validateForm() {
    clearFieldErrors();
    hideFormAlert();

    const isEditing = state.editingId !== null;
    let isValid = true;

    const rawId = els.inputId.value.trim();
    const idNum = Number(rawId);
    if (!isEditing) {
      if (rawId === "" || !Number.isInteger(idNum) || idNum < 1) {
        setFieldError(els.inputId, els.errorId, "Enter a valid positive integer ID.");
        isValid = false;
      }
    }

    const nameVal = els.inputName.value.trim();
    if (nameVal.length < 2 || nameVal.length > 50) {
      setFieldError(els.inputName, els.errorName, "Name must be between 2 and 50 characters.");
      isValid = false;
    } else if (!/^[A-Za-z ]+$/.test(nameVal) || nameVal.replace(/\s+/g, "").length === 0) {
      setFieldError(els.inputName, els.errorName, "Name must contain only letters and spaces.");
      isValid = false;
    }

    const rawAge = els.inputAge.value.trim();
    const ageNum = Number(rawAge);
    if (rawAge === "" || !Number.isInteger(ageNum) || ageNum <= 0 || ageNum > 100) {
      setFieldError(els.inputAge, els.errorAge, "Age must be a whole number from 1 to 100.");
      isValid = false;
    }

    const rawGpa = els.inputGpa.value.trim();
    const gpaNum = Number(rawGpa);
    const minGpa = isEditing ? 0 : 0.01;
    if (
      rawGpa === "" ||
      Number.isNaN(gpaNum) ||
      (isEditing ? gpaNum < 0 : gpaNum <= 0) ||
      gpaNum > 10
    ) {
      setFieldError(
        els.inputGpa,
        els.errorGpa,
        isEditing
          ? "GPA must be between 0.00 and 10.00."
          : `GPA must be greater than 0.00 and at most 10.00 (e.g. ${minGpa}).`
      );
      isValid = false;
    }

    const emailVal = els.inputEmail.value.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailVal || !emailPattern.test(emailVal)) {
      setFieldError(els.inputEmail, els.errorEmail, "Enter a valid email address.");
      isValid = false;
    }

    if (!isValid) return null;

    return {
      id: isEditing ? state.editingId : idNum,
      name: nameVal,
      age: ageNum,
      gpa: Number(gpaNum.toFixed(2)),
      email: emailVal,
    };
  }

  function updateGpaPreview() {
    const raw = els.inputGpa.value.trim();
    if (raw === "") {
      els.gpaGradePreview.classList.add("hidden");
      return;
    }
    const num = Number(raw);
    if (Number.isNaN(num) || num < 0 || num > 10) {
      els.gpaGradePreview.classList.add("hidden");
      return;
    }
    const grade = computeGrade(num);
    els.gpaGradePreview.textContent = `Grade: ${grade}`;
    els.gpaGradePreview.classList.remove("hidden");
  }

  // Form mode switching (Add vs Edit)
  function enterEditMode(student) {
    state.editingId = student.id;
    clearFieldErrors();
    hideFormAlert();

    els.formHeading.textContent = `Update Student #${student.id}`;
    els.editModeBadge.textContent = `Editing #${student.id}`;
    els.editModeBadge.classList.remove("hidden");
    els.cancelEditBtn.classList.remove("hidden");

    els.inputId.value = student.id;
    els.inputId.readOnly = true;
    els.inputId.disabled = true;
    els.idHint.textContent = "ID cannot be changed while editing";

    els.inputName.value = student.name;
    els.inputAge.value = student.age;
    els.inputGpa.value = student.gpa;
    els.inputEmail.value = student.email;
    els.inputGpa.min = "0";

    els.submitBtnText.textContent = "Update Student";
    els.resetFormBtn.textContent = "Reset Changes";

    updateGpaPreview();
    renderTable();

    els.form.scrollIntoView({ behavior: "smooth", block: "nearest" });
    els.inputName.focus();
  }

  function exitEditMode() {
    state.editingId = null;
    clearFieldErrors();
    hideFormAlert();

    els.form.reset();
    els.formHeading.textContent = "Add Student Record";
    els.editModeBadge.classList.add("hidden");
    els.cancelEditBtn.classList.add("hidden");

    els.inputId.readOnly = false;
    els.inputId.disabled = false;
    els.idHint.textContent = "Unique numeric ID";
    els.inputGpa.min = "0.01";

    els.submitBtnText.textContent = "Add Student";
    els.resetFormBtn.textContent = "Clear";

    updateGpaPreview();
    renderTable();
  }

  function setSubmitting(loading) {
    state.isSubmitting = loading;
    els.submitBtn.disabled = loading;
    els.resetFormBtn.disabled = loading;
    els.cancelEditBtn.disabled = loading;
    els.submitSpinner.classList.toggle("hidden", !loading);
    els.submitBtnText.textContent = loading
      ? state.editingId !== null
        ? "Updating..."
        : "Saving..."
      : state.editingId !== null
      ? "Update Student"
      : "Add Student";
  }

  function setLoading(loading) {
    state.isLoading = loading;
    els.refreshBtn.disabled = loading;
    els.refreshIcon.classList.toggle("spin", loading);
    els.tableLoading.classList.toggle("hidden", !loading);
    if (loading) {
      els.tableWrapper.classList.add("hidden");
      els.tableEmpty.classList.add("hidden");
    }
  }

  // Fetch all students across pages (backend limit max is 100, default is 2)
  async function fetchStudents() {
    setLoading(true);
    hideTableAlert();

    try {
      const limit = 100;
      let page = 1;
      let allStudents = [];
      let total = 0;

      while (true) {
        const data = await requestJson(API.listStudents(page, limit));
        const batch = Array.isArray(data?.students) ? data.students : [];
        total = typeof data?.total_students === "number" ? data.total_students : batch.length;
        allStudents = allStudents.concat(batch);

        if (allStudents.length >= total || batch.length < limit) {
          break;
        }
        page += 1;
      }

      state.students = allStudents;
      updateStats();
      renderTable();
    } catch (err) {
      state.students = [];
      updateStats();
      showTableAlert(err.message || "Unable to load student records.");
      els.tableWrapper.classList.add("hidden");
      els.tableEmpty.classList.add("hidden");
    } finally {
      setLoading(false);
    }
  }

  function updateStats() {
    const total = state.students.length;
    els.statTotal.textContent = String(total);

    if (total === 0) {
      els.statAvgGpa.textContent = "—";
      els.statGradeA.textContent = "0";
      return;
    }

    const sumGpa = state.students.reduce((acc, s) => acc + Number(s.gpa || 0), 0);
    const gradeACount = state.students.filter(
      (s) => (s.grade || computeGrade(s.gpa)) === "A"
    ).length;

    els.statAvgGpa.textContent = (sumGpa / total).toFixed(2);
    els.statGradeA.textContent = String(gradeACount);
  }

  function getFilteredAndSortedStudents() {
    const query = els.searchInput.value.trim().toLowerCase();
    const gradeFilter = els.gradeFilter.value;
    const [sortField, sortDir] = els.sortSelect.value.split(":");

    const filtered = state.students.filter((student) => {
      const grade = student.grade || computeGrade(student.gpa);
      if (gradeFilter !== "all" && grade !== gradeFilter) {
        return false;
      }
      if (!query) return true;

      const haystack = [
        String(student.id),
        String(student.name || ""),
        String(student.email || ""),
        String(student.age),
        String(student.gpa),
        grade,
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(query);
    });

    filtered.sort((a, b) => {
      let cmp = 0;
      if (sortField === "name") {
        cmp = String(a.name).localeCompare(String(b.name));
      } else if (sortField === "gpa") {
        cmp = Number(a.gpa) - Number(b.gpa);
      } else if (sortField === "age") {
        cmp = Number(a.age) - Number(b.age);
      } else {
        cmp = Number(a.id) - Number(b.id);
      }
      return sortDir === "desc" ? -cmp : cmp;
    });

    return filtered;
  }

  function renderTable() {
    if (state.isLoading) return;

    const rows = getFilteredAndSortedStudents();
    const totalCount = state.students.length;
    const shownCount = rows.length;

    els.filteredCountBadge.textContent =
      shownCount === totalCount
        ? `${totalCount} ${totalCount === 1 ? "record" : "records"}`
        : `${shownCount} of ${totalCount} records`;

    els.tbody.innerHTML = "";

    if (rows.length === 0) {
      els.tableWrapper.classList.add("hidden");
      els.tableEmpty.classList.remove("hidden");

      if (totalCount === 0) {
        els.emptyTitle.textContent = "No student records yet";
        els.emptySubtitle.textContent = "Add your first student using the form above.";
      } else {
        els.emptyTitle.textContent = "No matching students";
        els.emptySubtitle.textContent = "Try adjusting your search query or grade filter.";
      }
      return;
    }

    els.tableEmpty.classList.add("hidden");
    els.tableWrapper.classList.remove("hidden");

    const fragment = document.createDocumentFragment();

    for (const student of rows) {
      const tr = document.createElement("tr");
      if (state.editingId === student.id) {
        tr.classList.add("row-editing");
      }

      const grade = student.grade || computeGrade(student.gpa);

      const tdId = document.createElement("td");
      tdId.className = "cell-mono";
      tdId.textContent = `#${student.id}`;

      const tdName = document.createElement("td");
      tdName.className = "cell-name";
      tdName.textContent = student.name;

      const tdAge = document.createElement("td");
      tdAge.textContent = String(student.age);

      const tdGpa = document.createElement("td");
      tdGpa.className = "cell-mono";
      tdGpa.textContent = Number(student.gpa).toFixed(2);

      const tdGrade = document.createElement("td");
      const gradeBadge = document.createElement("span");
      gradeBadge.className = `grade-badge grade-${grade}`;
      gradeBadge.textContent = grade;
      tdGrade.appendChild(gradeBadge);

      const tdEmail = document.createElement("td");
      tdEmail.className = "cell-email";
      tdEmail.textContent = student.email;

      const tdActions = document.createElement("td");
      tdActions.className = "col-actions";

      const actionsWrap = document.createElement("div");
      actionsWrap.className = "row-actions";

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-sm btn-edit";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => enterEditMode(student));

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn btn-sm btn-delete";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", () => openDeleteModal(student));

      actionsWrap.appendChild(editBtn);
      actionsWrap.appendChild(deleteBtn);
      tdActions.appendChild(actionsWrap);

      tr.appendChild(tdId);
      tr.appendChild(tdName);
      tr.appendChild(tdAge);
      tr.appendChild(tdGpa);
      tr.appendChild(tdGrade);
      tr.appendChild(tdEmail);
      tr.appendChild(tdActions);

      fragment.appendChild(tr);
    }

    els.tbody.appendChild(fragment);
  }

  // Create / Update submit handler
  async function handleFormSubmit(event) {
    event.preventDefault();
    if (state.isSubmitting) return;

    const payload = validateForm();
    if (!payload) return;

    setSubmitting(true);
    const isEditing = state.editingId !== null;

    try {
      if (isEditing) {
        const updateBody = {
          name: payload.name,
          age: payload.age,
          gpa: payload.gpa,
          email: payload.email,
        };
        const updated = await requestJson(API.updateStudent(payload.id), {
          method: "PUT",
          body: JSON.stringify(updateBody),
        });
        showToast(`Updated ${updated.name} (#${updated.id}).`, "success");
        exitEditMode();
      } else {
        const created = await requestJson(API.createStudent, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast(`Added ${created.name} (#${created.id}).`, "success");
        exitEditMode();
      }

      await fetchStudents();
    } catch (err) {
      showFormAlert(err.message || "Could not save student record.");
    } finally {
      setSubmitting(false);
    }
  }

  // Delete modal handlers
  function openDeleteModal(student) {
    state.pendingDeleteStudent = student;
    els.deleteModalMessage.textContent = `Are you sure you want to delete ${student.name} (#${student.id})? This action cannot be undone.`;
    els.deleteModal.classList.remove("hidden");
    els.deleteConfirmBtn.focus();
  }

  function closeDeleteModal() {
    if (state.isDeleting) return;
    state.pendingDeleteStudent = null;
    els.deleteModal.classList.add("hidden");
  }

  function setDeleting(loading) {
    state.isDeleting = loading;
    els.deleteConfirmBtn.disabled = loading;
    els.deleteCancelBtn.disabled = loading;
    els.deleteModalClose.disabled = loading;
    els.deleteSpinner.classList.toggle("hidden", !loading);
    els.deleteConfirmText.textContent = loading ? "Deleting..." : "Delete";
  }

  async function confirmDelete() {
    const student = state.pendingDeleteStudent;
    if (!student || state.isDeleting) return;

    setDeleting(true);
    try {
      await requestJson(API.deleteStudent(student.id), {
        method: "DELETE",
      });

      if (state.editingId === student.id) {
        exitEditMode();
      }

      state.isDeleting = false;
      closeDeleteModal();
      showToast(`Deleted ${student.name} (#${student.id}).`, "success");
      await fetchStudents();
    } catch (err) {
      state.isDeleting = false;
      closeDeleteModal();
      showToast(err.message || "Failed to delete student.", "error");
    } finally {
      setDeleting(false);
    }
  }

  // Event listeners
  els.form.addEventListener("submit", handleFormSubmit);
  els.formAlertClose.addEventListener("click", hideFormAlert);
  els.cancelEditBtn.addEventListener("click", exitEditMode);

  els.resetFormBtn.addEventListener("click", () => {
    if (state.editingId !== null) {
      const current = state.students.find((s) => s.id === state.editingId);
      if (current) {
        enterEditMode(current);
        return;
      }
    }
    exitEditMode();
  });

  els.inputGpa.addEventListener("input", updateGpaPreview);

  for (const input of [
    els.inputId,
    els.inputName,
    els.inputAge,
    els.inputGpa,
    els.inputEmail,
  ]) {
    input.addEventListener("input", () => {
      input.classList.remove("input-invalid");
      const errMap = {
        "student-id": els.errorId,
        "student-name": els.errorName,
        "student-age": els.errorAge,
        "student-gpa": els.errorGpa,
        "student-email": els.errorEmail,
      };
      if (errMap[input.id]) {
        errMap[input.id].textContent = "";
      }
    });
  }

  els.searchInput.addEventListener("input", renderTable);
  els.gradeFilter.addEventListener("change", renderTable);
  els.sortSelect.addEventListener("change", renderTable);
  els.refreshBtn.addEventListener("click", fetchStudents);
  els.retryFetchBtn.addEventListener("click", fetchStudents);

  els.deleteCancelBtn.addEventListener("click", closeDeleteModal);
  els.deleteModalClose.addEventListener("click", closeDeleteModal);
  els.deleteConfirmBtn.addEventListener("click", confirmDelete);
  els.deleteModal.addEventListener("click", (event) => {
    if (event.target === els.deleteModal) {
      closeDeleteModal();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.deleteModal.classList.contains("hidden")) {
      closeDeleteModal();
    }
  });

  // Initial load
  fetchStudents();
})();
