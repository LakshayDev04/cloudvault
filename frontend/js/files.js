
document.addEventListener("DOMContentLoaded", async () => {
  const user = await requireAuthentication();
  if (!user) return;

  const fileInput = document.getElementById("fileInput");
  const browseButton = document.getElementById("browseButton");
  const uploadZone = document.getElementById("uploadZone");
  const uploadProgress = document.getElementById("uploadProgress");
  const progressText = document.getElementById("progressText");
  const progressFill = document.getElementById("progressFill");
  const uploadMessage = document.getElementById("uploadMessage");
  const fileSearch = document.getElementById("fileSearch");
  const fileFilter = document.getElementById("fileFilter");

const fileList = document.getElementById("fileList");
const logoutButton = document.getElementById("logoutButton");
const themeToggle = document.getElementById("themeToggle");

// Storage usage elements
const storagePercentage = document.getElementById("storagePercentage");
const storageProgressFill = document.getElementById("storageProgressFill");
const storageUsed = document.getElementById("storageUsed");
const storageAvailable = document.getElementById("storageAvailable");
const storageTotal = document.getElementById("storageTotal");


  const MAX_FILE_SIZE = 50 * 1024 * 1024;
  let files = [];

  // Display the signed-in user.
  const sidebarName = document.getElementById("sidebarName");
  const sidebarAvatar = document.getElementById("sidebarAvatar");

  if (sidebarName) {
    sidebarName.textContent = user.name || user.email || "User";
  }

  if (sidebarAvatar) {
    sidebarAvatar.textContent = (user.name || user.email || "U")
      .trim()
      .charAt(0)
      .toUpperCase();
  }

  // Theme handling.
  const savedTheme = localStorage.getItem("cloudvault-theme") || "light";
  document.documentElement.setAttribute("data-theme", savedTheme);

  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      const currentTheme =
        document.documentElement.getAttribute("data-theme") || "light";

      const nextTheme = currentTheme === "dark" ? "light" : "dark";

      document.documentElement.setAttribute("data-theme", nextTheme);
      localStorage.setItem("cloudvault-theme", nextTheme);
    });
  }

  // Logout.
  if (logoutButton) {
    logoutButton.addEventListener("click", () => {
      sessionStorage.removeItem("cloudvault-token");
      sessionStorage.removeItem("cloudvault-user");
      window.location.replace("login.html");
    });
  }

  // Format file sizes.
  function formatFileSize(bytes) {
    if (!bytes) return "0 B";

    const units = ["B", "KB", "MB", "GB"];
    const index = Math.min(
      Math.floor(Math.log(bytes) / Math.log(1024)),
      units.length - 1
    );

    return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
  }


  // Update storage usage indicator.
  function updateStorageUsage(storage) {
    if (!storage) return;

    const usedBytes = Number(storage.usedBytes) || 0;
    const quotaBytes = Number(storage.quotaBytes) || (1024 ** 3);
    const availableBytes = Number(storage.availableBytes) || 0;

    const percentage = Math.min(
      100,
      Math.max(0, Number(storage.usagePercent) || 0)
    );

    if (storagePercentage) {
      storagePercentage.textContent =
  percentage > 0 && percentage < 0.1
    ? "<0.1% used"
    : `${percentage.toFixed(1)}% used`;
    }

    if (storageUsed) {
      storageUsed.textContent = formatFileSize(usedBytes);
    }

    if (storageAvailable) {
      storageAvailable.textContent = formatFileSize(availableBytes);
    }

    if (storageTotal) {
      storageTotal.textContent = formatFileSize(quotaBytes);
    }

    if (storageProgressFill) {
     storageProgressFill.style.width =
  percentage > 0 ? `${Math.max(0.5, percentage)}%` : "0%";

      storageProgressFill.classList.remove("warning", "danger");

      if (percentage >= 90) {
        storageProgressFill.classList.add("danger");
      } else if (percentage >= 75) {
        storageProgressFill.classList.add("warning");
      }
    }
  }


  // Safely create a table cell.
  function createCell(value) {
    const cell = document.createElement("td");
    cell.textContent = value;
    return cell;
  }

  // Display upload messages.
  function showMessage(message, type = "success") {
    if (!uploadMessage) return;

    uploadMessage.textContent = message;
    uploadMessage.dataset.type = type;
    uploadMessage.hidden = false;
  }

  // Load the user's files.

async function loadFiles() {
  try {
    const data = await apiRequest("/files");

    files = data.files || [];

    // Update storage usage indicator
    updateStorageUsage(data.storage);

    renderFiles();
  } catch (error) {

      console.error("Unable to load files:", error);

      fileList.replaceChildren();

      const row = document.createElement("tr");
      const cell = createCell("Unable to load files. Please refresh the page.");
      cell.colSpan = 6;
      row.appendChild(cell);
      fileList.appendChild(row);
    }
  }

  // Render files in the table.
  function renderFiles() {
    if (!fileList) return;

    fileList.replaceChildren();

    const searchTerm = (fileSearch?.value || "").toLowerCase();
    const selectedStatus = fileFilter?.value || "all";

    const filteredFiles = files.filter(file => {
      const matchesSearch = file.original_name
        .toLowerCase()
        .includes(searchTerm);

      const matchesStatus =
        selectedStatus === "all" ||
        file.upload_status === selectedStatus;

      return matchesSearch && matchesStatus;
    });

    if (filteredFiles.length === 0) {
      const row = document.createElement("tr");
      const cell = createCell(
        files.length === 0
          ? "No files uploaded yet."
          : "No files match your search."
      );

      cell.colSpan = 6;
      row.appendChild(cell);
      fileList.appendChild(row);
      return;
    }

    filteredFiles.forEach(file => {
      const row = document.createElement("tr");

      row.appendChild(createCell(file.original_name));
      row.appendChild(createCell(formatFileSize(Number(file.file_size))));
      row.appendChild(createCell(file.chunk_count ?? 0));
      row.appendChild(createCell(file.replica_count ?? 0));

      const statusCell = createCell(file.upload_status || "Unknown");
      statusCell.className = `status-${file.upload_status || "unknown"}`;
      row.appendChild(statusCell);

      row.appendChild(
        createCell(
          file.created_at
            ? new Date(file.created_at).toLocaleDateString()
            : "—"
        )
      );


      const actionCell = document.createElement("td");

      // Download button
      const downloadButton = document.createElement("button");

      downloadButton.type = "button";
      downloadButton.textContent = "Download";
      downloadButton.className = "download-button";
      downloadButton.disabled = file.upload_status !== "completed";

      downloadButton.addEventListener("click", () => {
        downloadFile(file);
      });

      actionCell.appendChild(downloadButton);

      // Delete button
      const deleteButton = document.createElement("button");

      deleteButton.type = "button";
      deleteButton.textContent = "Delete";
      deleteButton.className = "delete-button";
      deleteButton.disabled = !["completed", "deleting"].includes(
        file.upload_status
      );

      deleteButton.addEventListener("click", () => {
        deleteFile(file, deleteButton);
      });

      actionCell.appendChild(deleteButton);

      row.appendChild(actionCell);


      fileList.appendChild(row);
    });
  }

  // Upload one file and report progress.
  function uploadSingleFile(file) {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append("file", file);

      const xhr = new XMLHttpRequest();

      xhr.open("POST", `${API_BASE_URL}/files/upload`);

      const token = getAuthToken();

      if (token) {
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      }

      xhr.upload.addEventListener("progress", event => {
        if (!event.lengthComputable) return;

        const percentage = Math.round(
          (event.loaded / event.total) * 100
        );

        progressFill.style.width = `${percentage}%`;
        progressText.textContent =
          `Uploading ${file.name}: ${percentage}%`;
      });

      xhr.addEventListener("load", () => {
        let response;

        try {
          response = JSON.parse(xhr.responseText);
        } catch {
          reject(new Error("Invalid server response."));
          return;
        }

        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(response);
        } else {
          reject(new Error(response.message || "Upload failed."));
        }
      });

      xhr.addEventListener("error", () => {
        reject(new Error("Network error during upload."));
      });

      xhr.addEventListener("abort", () => {
        reject(new Error("Upload cancelled."));
      });

      xhr.send(formData);
    });
  }

  // Upload selected files sequentially.
  async function uploadFiles(selectedFiles) {
    const validFiles = Array.from(selectedFiles);

    if (validFiles.length === 0) return;

    uploadProgress.hidden = false;
    uploadMessage.hidden = true;

    let successfulUploads = 0;
    let failedUploads = 0;

    for (let i = 0; i < validFiles.length; i++) {
      const file = validFiles[i];

      progressFill.style.width = "0%";

      if (file.size > MAX_FILE_SIZE) {
        failedUploads++;
        showMessage(
          `${file.name} exceeds the 50 MiB upload limit.`,
          "error"
        );
        continue;
      }

      progressText.textContent =
        `Preparing ${i + 1} of ${validFiles.length}: ${file.name}`;

      try {
        await uploadSingleFile(file);
        successfulUploads++;
      } catch (error) {
        failedUploads++;
        console.error(`Upload failed for ${file.name}:`, error);
        showMessage(`${file.name}: ${error.message}`, "error");
      }
    }

    progressFill.style.width = "100%";
    progressText.textContent = "Upload process finished.";

    await loadFiles();

    if (failedUploads === 0) {
      showMessage(
        `${successfulUploads} file(s) uploaded successfully.`,
        "success"
      );
    } else {
      showMessage(
        `${successfulUploads} uploaded; ${failedUploads} failed.`,
        "error"
      );
    }

    fileInput.value = "";
  }

  // Download a file.
  async function downloadFile(file) {
    try {
      const response = await fetch(
        `${API_BASE_URL}/files/${encodeURIComponent(file.file_id)}/download`,
        {
          headers: {
            Authorization: `Bearer ${getAuthToken()}`
          }
        }
      );

      if (!response.ok) {
        let errorMessage = "Unable to download file.";

        try {
          const errorData = await response.json();
          errorMessage = errorData.message || errorMessage;
        } catch {
          // Keep the fallback error message.
        }

        throw new Error(errorMessage);
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);

      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = file.original_name;
      document.body.appendChild(link);
      link.click();
      link.remove();

      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      console.error("Download failed:", error);
      alert(error.message);
    }
  }

// Delete a file and its physical replicas.
async function deleteFile(file, button) {
    const confirmed = window.confirm(
        `Are you sure you want to permanently delete "${file.original_name}" and all its replicas?`
    );

    if (!confirmed) return;

    try {
        button.disabled = true;
        button.textContent = "Deleting...";

        const response = await fetch(
            `${API_BASE_URL}/files/${encodeURIComponent(file.file_id)}`,
            {
                method: "DELETE",
                headers: {
                    Authorization: `Bearer ${getAuthToken()}`
                }
            }
        );

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "File deletion failed.");
        }

        showMessage(
            `${file.original_name} deleted successfully.`,
            "success"
        );

        await loadFiles();

    } catch (error) {
        console.error("Delete failed:", error);

        alert(error.message);

        await loadFiles();
    }
}


  // Browse button.
  browseButton?.addEventListener("click", () => {
    fileInput.click();
  });

  // File selection.
  fileInput?.addEventListener("change", event => {
    uploadFiles(event.target.files);
  });

  // Drag and drop.
  if (uploadZone) {
    uploadZone.addEventListener("dragover", event => {
      event.preventDefault();
      uploadZone.classList.add("drag-over");
    });

    uploadZone.addEventListener("dragleave", () => {
      uploadZone.classList.remove("drag-over");
    });

    uploadZone.addEventListener("drop", event => {
      event.preventDefault();
      uploadZone.classList.remove("drag-over");

      if (event.dataTransfer?.files?.length) {
        uploadFiles(event.dataTransfer.files);
      }
    });
  }

  // Search and filter.
  fileSearch?.addEventListener("input", renderFiles);
  fileFilter?.addEventListener("change", renderFiles);

  // Initial file list.
  await loadFiles();
});
