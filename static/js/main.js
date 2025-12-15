// Stack Panel File Manager - Main JavaScript
class StackPanelFileManager {
    constructor() {
        this.currentPath = '/';
        this.selectedFiles = [];
        this.touchStartX = 0;
        this.touchStartY = 0;
        this.touchEndX = 0;
        this.touchEndY = 0;
        this.init();
    }

    init() {
        this.bindEvents();
        this.loadFiles('/');
        this.updateServerInfo();
        setInterval(() => this.updateServerInfo(), 30000); // Update every 30 seconds
    }

    handleAuthError() {
        this.showMessage('Session expired. Redirecting to login...');
        setTimeout(() => {
            window.location.href = '/login';
        }, 2000);
    }

    async apiCall(url, options = {}) {
        const response = await fetch(url, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...options.headers
            }
        });

        if (response.status === 401) {
            this.handleAuthError();
            return null;
        }

        return await response.json();
    }

    bindEvents() {
        // Navigation events
        document.getElementById('refresh-btn').addEventListener('click', () => {
            this.loadFiles(this.currentPath);
        });

        document.getElementById('upload-btn').addEventListener('click', () => {
            document.getElementById('upload-path').value = this.currentPath;
            document.getElementById('upload-modal').style.display = 'block';
        });

        document.getElementById('new-folder-btn').addEventListener('click', () => {
            document.getElementById('folder-path').value = this.currentPath;
            document.getElementById('folder-modal').style.display = 'block';
        });

        document.getElementById('search-btn').addEventListener('click', () => {
            this.showSearchModal();
        });

        // File actions
        document.getElementById('select-all').addEventListener('click', () => {
            this.selectAllFiles();
        });

        document.getElementById('download-selected').addEventListener('click', () => {
            this.downloadSelectedFiles();
        });

        document.getElementById('delete-selected').addEventListener('click', () => {
            this.deleteSelectedFiles();
        });

        document.getElementById('compress-selected').addEventListener('click', () => {
            this.compressSelectedFiles();
        });

        document.getElementById('copy-selected').addEventListener('click', () => {
            this.showCopyModal();
        });

        document.getElementById('move-selected').addEventListener('click', () => {
            this.showMoveModal();
        });

        // Modal events
        document.querySelectorAll('.close, .modal .cancel').forEach(el => {
            el.addEventListener('click', () => {
                el.closest('.modal').style.display = 'none';
            });
        });

        // Close modal when clicking outside
        window.addEventListener('click', (e) => {
            const modals = document.querySelectorAll('.modal');
            modals.forEach(modal => {
                if (e.target === modal) {
                    modal.style.display = 'none';
                }
            });
        });

        // Browse button for upload
        document.getElementById('browse-btn').addEventListener('click', () => {
            document.getElementById('file-input').click();
        });

        // Upload form submission
        document.getElementById('upload-form').addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleUpload();
        });

        // Folder form submission
        document.getElementById('folder-form').addEventListener('submit', (e) => {
            e.preventDefault();
            this.createFolder();
        });

        // Drag and drop for uploads
        const uploadArea = document.getElementById('upload-area');
        uploadArea.addEventListener('dragover', (e) => {
            e.preventDefault();
            uploadArea.style.borderColor = '#4361ee';
            uploadArea.style.backgroundColor = 'rgba(67, 97, 238, 0.1)';
        });

        uploadArea.addEventListener('dragleave', (e) => {
            e.preventDefault();
            uploadArea.style.borderColor = '#2d3748';
            uploadArea.style.backgroundColor = '';
        });

        uploadArea.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadArea.style.borderColor = '#2d3748';
            uploadArea.style.backgroundColor = '';

            const files = e.dataTransfer.files;
            this.handleFileDrop(files);
        });

        // Add logout functionality
        const logoutBtn = document.createElement('button');
        logoutBtn.id = 'logout-btn';
        logoutBtn.innerHTML = '<i class="fas fa-sign-out-alt"></i> Logout';
        logoutBtn.title = 'Logout';
        logoutBtn.style.marginLeft = '10px';
        logoutBtn.style.background = 'var(--danger-color)';
        logoutBtn.style.color = 'white';
        logoutBtn.style.border = 'none';
        logoutBtn.style.borderRadius = '4px';
        logoutBtn.style.padding = '8px 12px';
        logoutBtn.style.cursor = 'pointer';
        logoutBtn.style.display = 'flex';
        logoutBtn.style.alignItems = 'center';
        logoutBtn.style.gap = '5px';

        document.querySelector('.actions').appendChild(logoutBtn);

        logoutBtn.addEventListener('click', () => {
            if (confirm('Are you sure you want to log out?')) {
                fetch('/logout')
                    .then(() => {
                        window.location.href = '/login';
                    })
                    .catch(() => {
                        window.location.href = '/login';
                    });
            }
        });

        // Add touch support for mobile
        this.addTouchSupport();

        // Enable smart selection for mobile
        this.enableSmartSelection();
    }

    addTouchSupport() {
        // Add touch event support for mobile devices
        if ('ontouchstart' in window || navigator.maxTouchPoints) {
            // Add touch-friendly features for mobile
            document.addEventListener('touchstart', this.handleTouchStart.bind(this), { passive: true });
            document.addEventListener('touchmove', this.handleTouchMove.bind(this), { passive: false });

            // Add gesture support for mobile
            this.addGestureSupport();
        }
    }

    addGestureSupport() {
        // Add swipe gestures for mobile navigation
        let touchStartX = 0;
        let touchStartY = 0;

        document.addEventListener('touchstart', (event) => {
            const touch = event.touches[0];
            touchStartX = touch.clientX;
            touchStartY = touch.clientY;
        }, { passive: true });

        document.addEventListener('touchend', (event) => {
            const touch = event.changedTouches[0];
            const touchEndX = touch.clientX;
            const touchEndY = touch.clientY;

            const dx = touchEndX - touchStartX;
            const dy = touchEndY - touchStartY;

            // Horizontal swipe
            if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 50) {
                if (dx > 0) {
                    // Swipe right - go back
                    this.goToParent();
                }
            }
        }, { passive: true });
    }

    handleTouchStart(e) {
        // Store touch start position for swipe detection
        const touch = e.touches[0];
        this.touchStartX = touch.clientX;
        this.touchStartY = touch.clientY;
    }

    handleTouchMove(e) {
        // Prevent scrolling when touching file items on mobile
        if (e.target.closest('.file-item')) {
            e.preventDefault();
        }
    }

    // Smart selection for mobile
    enableSmartSelection() {
        // On mobile, long press could select items
        let pressTimer = null;

        document.addEventListener('touchstart', (e) => {
            if (e.target.closest('.file-item')) {
                pressTimer = window.setTimeout(() => {
                    const item = e.target.closest('.file-item');
                    this.toggleSelectFile(item);
                    this.showContextMenu(e, item);
                }, 500); // 500ms long press
            }
        });

        document.addEventListener('touchend', () => {
            clearTimeout(pressTimer);
            pressTimer = null;
        });

        document.addEventListener('touchmove', () => {
            clearTimeout(pressTimer);
            pressTimer = null;
        });
    }

    showContextMenu(e, item) {
        e.preventDefault();

        // Create context menu for mobile
        const contextMenu = document.createElement('div');
        contextMenu.className = 'context-menu';
        contextMenu.style.cssText = `
            position: fixed;
            top: ${e.clientY}px;
            left: ${e.clientX}px;
            background: var(--card-bg);
            border: 1px solid var(--border-color);
            border-radius: 6px;
            padding: 5px;
            z-index: 10000;
            box-shadow: 0 4px 12px rgba(0,0,0,0.3);
            min-width: 150px;
        `;

        const path = item.dataset.path;
        const isDir = item.classList.contains('directory');

        const menuItems = [
            { text: 'Open', action: () => this.openFile(path) },
            { text: 'Preview', action: () => this.previewFile(path), disabled: isDir },
            { text: 'Rename', action: () => this.renameFile(path) },
            { text: 'Permissions', action: () => this.showPermissionsModal(path) },
            { text: 'Delete', action: () => this.deleteFile(path) }
        ];

        menuItems.forEach(item => {
            if (item.disabled) return;

            const menuItem = document.createElement('div');
            menuItem.className = 'context-menu-item';
            menuItem.textContent = item.text;
            menuItem.style.cssText = `
                padding: 12px 16px;
                cursor: pointer;
                border-bottom: 1px solid var(--border-color);
            `;

            menuItem.addEventListener('click', () => {
                item.action();
                document.body.removeChild(contextMenu);
            });

            menuItem.addEventListener('mouseenter', () => {
                menuItem.style.backgroundColor = 'var(--hover-bg)';
            });

            menuItem.addEventListener('mouseleave', () => {
                menuItem.style.backgroundColor = '';
            });

            contextMenu.appendChild(menuItem);
        });

        // Add last item without border
        const lastItem = contextMenu.querySelector('.context-menu-item:last-child');
        if (lastItem) {
            lastItem.style.borderBottom = 'none';
        }

        document.body.appendChild(contextMenu);

        // Remove context menu when clicking elsewhere
        const removeMenu = () => {
            if (document.body.contains(contextMenu)) {
                document.body.removeChild(contextMenu);
            }
            document.removeEventListener('click', removeMenu);
        };

        setTimeout(() => {
            document.addEventListener('click', removeMenu);
        }, 100);
    }

    async loadFiles(path) {
        try {
            const response = await fetch(`/api/files?path=${encodeURIComponent(path)}`);

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (data.error) {
                this.showError(data.error);
                return;
            }

            this.currentPath = data.current_path;
            document.getElementById('current-path').textContent = this.currentPath;
            this.selectedFiles = [];

            const fileList = document.getElementById('file-list');
            fileList.innerHTML = '';

            // Add parent directory link if not root
            if (data.parent_path) {
                const parentItem = document.createElement('div');
                parentItem.className = 'file-item directory';
                parentItem.innerHTML = `
                    <div class="file-icon"><i class="fas fa-level-up-alt"></i></div>
                    <div class="file-name" onclick="stackPanel.goToParent()">.. (Parent Directory)</div>
                    <div class="file-size">-</div>
                    <div class="file-modified">-</div>
                    <div class="file-actions">
                        <button title="Go Up"><i class="fas fa-arrow-up"></i></button>
                    </div>
                `;
                fileList.appendChild(parentItem);
            }

            // Add files and directories
            data.files.forEach(file => {
                const fileItem = document.createElement('div');
                fileItem.className = `file-item ${file.is_dir ? 'directory' : 'file'}`;
                fileItem.dataset.path = file.path;

                const icon = file.is_dir ? 'fa-folder' : this.getFileIcon(file.mime_type);
                const size = file.is_dir ? '-' : this.formatFileSize(file.size);

                fileItem.innerHTML = `
                    <div class="file-icon"><i class="fas ${icon}"></i></div>
                    <div class="file-name" onclick="stackPanel.openFile('${file.path}')">${file.name}</div>
                    <div class="file-size">${size}</div>
                    <div class="file-modified">${file.modified}</div>
                    <div class="file-actions">
                        ${file.is_dir ? '' : `<button onclick="stackPanel.previewFile('${file.path}')" title="Preview"><i class="fas fa-eye"></i></button>`}
                        <button onclick="stackPanel.renameFile('${file.path}')" title="Rename"><i class="fas fa-edit"></i></button>
                        <button onclick="stackPanel.showPermissionsModal('${file.path}')" title="Permissions"><i class="fas fa-lock"></i></button>
                        <button onclick="stackPanel.deleteFile('${file.path}')" title="Delete"><i class="fas fa-trash"></i></button>
                    </div>
                `;

                // Add selection event
                fileItem.addEventListener('click', (e) => {
                    if (!e.target.closest('.file-actions button')) {
                        this.toggleSelectFile(fileItem);
                    }
                });

                // Add touch event for mobile
                fileItem.addEventListener('touchend', (e) => {
                    if (!e.target.closest('.file-actions button')) {
                        // Prevent double execution on devices that fire both touch and click
                        e.preventDefault();
                        this.toggleSelectFile(fileItem);
                    }
                });

                // Add context menu for mobile
                fileItem.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    this.showContextMenu(e, fileItem);
                });

                fileList.appendChild(fileItem);
            });

            if (data.files.length === 0 && !data.parent_path) {
                fileList.innerHTML = '<div class="loading">Root directory is empty</div>';
            }
        } catch (error) {
            this.showError('Failed to load files: ' + error.message);
        }
    }

    goToParent() {
        const parentPath = this.getParentPath(this.currentPath);
        this.loadFiles(parentPath);
    }

    getParentPath(path) {
        if (path === '/' || path === '') return '/';
        const parts = path.split('/').filter(p => p !== '');
        parts.pop();
        return parts.length > 0 ? '/' + parts.join('/') : '/';
    }

    async openFile(path) {
        try {
            // Check if it's a directory
            const response = await fetch(`/api/files?path=${encodeURIComponent(path)}`);

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (!data.error) {
                // It's a directory, navigate to it
                this.loadFiles(path);
            } else {
                // It's a file, download it
                window.location.href = `/api/download/${encodeURIComponent(path)}`;
            }
        } catch (error) {
            this.showError('Failed to open item: ' + error.message);
        }
    }

    async previewFile(path) {
        try {
            const response = await fetch(`/api/preview/${encodeURIComponent(path)}`);

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (data.error) {
                this.showError(data.error);
                return;
            }

            document.getElementById('preview-title').textContent = `Preview: ${data.name}`;
            document.getElementById('preview-content').textContent = data.content;
            document.getElementById('preview-modal').style.display = 'block';
        } catch (error) {
            this.showError('Failed to preview file: ' + error.message);
        }
    }

    async renameFile(path) {
        const newName = prompt('Enter new name:', path.split('/').pop());
        if (newName) {
            try {
                const response = await fetch('/api/rename', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        old_path: path,
                        new_name: newName
                    })
                });

                if (response.status === 401) {
                    this.handleAuthError();
                    return;
                }

                const data = await response.json();

                if (data.error) {
                    this.showError(data.error);
                } else {
                    this.showMessage('Renamed successfully');
                    this.loadFiles(this.currentPath);
                }
            } catch (error) {
                this.showError('Failed to rename: ' + error.message);
            }
        }
    }

    // Advanced file operations
    showPermissionsModal(path) {
        // Create permissions modal if it doesn't exist
        if (!document.getElementById('permissions-modal')) {
            this.createPermissionsModal();
        }

        document.getElementById('permissions-modal').style.display = 'block';
        this.loadPermissions(path);
    }

    createPermissionsModal() {
        const modal = document.createElement('div');
        modal.id = 'permissions-modal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3>File Permissions</h3>
                    <span class="close">&times;</span>
                </div>
                <div class="modal-body">
                    <div class="permissions-container">
                        <div class="permission-info">
                            <p><strong>Path:</strong> <span id="perm-path"></span></p>
                            <p><strong>Current Mode:</strong> <span id="perm-mode"></span></p>
                        </div>
                        <div class="permission-checkboxes">
                            <h4>Permissions:</h4>
                            <label><input type="checkbox" id="perm-read" disabled> Read</label>
                            <label><input type="checkbox" id="perm-write" disabled> Write</label>
                            <label><input type="checkbox" id="perm-execute" disabled> Execute</label>
                        </div>
                        <div class="permission-input">
                            <label for="perm-octal">Octal Permissions (e.g., 755, 644):</label>
                            <input type="text" id="perm-octal" placeholder="e.g., 755">
                        </div>
                    </div>
                </div>
                <div class="modal-footer">
                    <button id="set-permissions-btn">Set Permissions</button>
                    <button class="cancel">Cancel</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        // Add event listeners
        document.getElementById('set-permissions-btn').addEventListener('click', () => {
            this.setPermissions();
        });

        document.querySelectorAll('#permissions-modal .close, #permissions-modal .cancel').forEach(el => {
            el.addEventListener('click', () => {
                el.closest('.modal').style.display = 'none';
            });
        });

        // Close modal when clicking outside
        document.getElementById('permissions-modal').addEventListener('click', (e) => {
            if (e.target === document.getElementById('permissions-modal')) {
                document.getElementById('permissions-modal').style.display = 'none';
            }
        });
    }

    async loadPermissions(path) {
        try {
            const response = await fetch(`/api/permissions?path=${encodeURIComponent(path)}`);

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (data.error) {
                this.showError(data.error);
                return;
            }

            // Update UI with permissions info
            document.getElementById('perm-path').textContent = path;
            document.getElementById('perm-mode').textContent = data.mode;
            document.getElementById('perm-read').checked = data.readable;
            document.getElementById('perm-write').checked = data.writable;
            document.getElementById('perm-execute').checked = data.executable;

            // Store path for setting permissions
            document.getElementById('perm-octal').dataset.path = path;
        } catch (error) {
            this.showError('Failed to load permissions: ' + error.message);
        }
    }

    async setPermissions() {
        const path = document.getElementById('perm-octal').dataset.path;
        const octal = document.getElementById('perm-octal').value;

        if (!octal || !/^[0-7]{3}$/.test(octal)) {
            this.showError('Please enter a valid octal permission (e.g., 755, 644)');
            return;
        }

        try {
            const response = await fetch('/api/permissions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    path: path,
                    permissions: octal
                })
            });

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (data.error) {
                this.showError(data.error);
            } else {
                this.showMessage('Permissions updated successfully');
                document.getElementById('permissions-modal').style.display = 'none';
                this.loadFiles(this.currentPath); // Refresh the file list
            }
        } catch (error) {
            this.showError('Failed to set permissions: ' + error.message);
        }
    }

    showMoveModal() {
        if (this.selectedFiles.length === 0) {
            this.showError('Please select files/folders to move');
            return;
        }

        // Create move modal if it doesn't exist
        if (!document.getElementById('move-modal')) {
            this.createMoveModal('move');
        }

        document.getElementById('move-modal').style.display = 'block';
        document.getElementById('move-operation-type').textContent = 'Move';
        document.getElementById('move-operation').value = 'move';
        document.getElementById('move-source-paths').value = JSON.stringify(this.selectedFiles);
    }

    showCopyModal() {
        if (this.selectedFiles.length === 0) {
            this.showError('Please select files/folders to copy');
            return;
        }

        // Create move modal if it doesn't exist (reuse for copy)
        if (!document.getElementById('move-modal')) {
            this.createMoveModal('copy');
        }

        document.getElementById('move-modal').style.display = 'block';
        document.getElementById('move-operation-type').textContent = 'Copy';
        document.getElementById('move-operation').value = 'copy';
        document.getElementById('move-source-paths').value = JSON.stringify(this.selectedFiles);
    }

    createMoveModal(operation) {
        const modal = document.createElement('div');
        modal.id = 'move-modal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3><span id="move-operation-type">${operation.charAt(0).toUpperCase() + operation.slice(1)}</span> Files</h3>
                    <span class="close">&times;</span>
                </div>
                <div class="modal-body">
                    <div class="move-container">
                        <p>Selected ${operation === 'move' ? 'items will be moved' : 'items will be copied'} to:</p>
                        <div class="path-selector">
                            <input type="text" id="move-destination" placeholder="Destination path" value="${this.currentPath}">
                            <button id="browse-destination-btn">Browse</button>
                        </div>
                        <input type="hidden" id="move-source-paths">
                        <input type="hidden" id="move-operation">
                    </div>
                </div>
                <div class="modal-footer">
                    <button id="execute-move-btn">${operation.charAt(0).toUpperCase() + operation.slice(1)}</button>
                    <button class="cancel">Cancel</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        // Add event listeners
        document.getElementById('browse-destination-btn').addEventListener('click', () => {
            this.browseDestination();
        });

        document.getElementById('execute-move-btn').addEventListener('click', () => {
            this.executeMoveOrCopy();
        });

        document.querySelectorAll('#move-modal .close, #move-modal .cancel').forEach(el => {
            el.addEventListener('click', () => {
                el.closest('.modal').style.display = 'none';
            });
        });

        // Close modal when clicking outside
        document.getElementById('move-modal').addEventListener('click', (e) => {
            if (e.target === document.getElementById('move-modal')) {
                document.getElementById('move-modal').style.display = 'none';
            }
        });
    }

    browseDestination() {
        // For now, just prompt for path - in a real implementation, this would open a directory browser
        const path = prompt('Enter destination path:', this.currentPath);
        if (path) {
            document.getElementById('move-destination').value = path;
        }
    }

    async executeMoveOrCopy() {
        const destination = document.getElementById('move-destination').value;
        const sourcePaths = JSON.parse(document.getElementById('move-source-paths').value);
        const operation = document.getElementById('move-operation').value;

        if (!destination) {
            this.showError('Please enter a destination path');
            return;
        }

        try {
            const response = await fetch(`/api/${operation}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    source_paths: sourcePaths,
                    destination: destination
                })
            });

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (data.error) {
                this.showError(data.error);
            } else {
                this.showMessage(`${operation === 'move' ? 'Moved' : 'Copied'} successfully`);
                document.getElementById('move-modal').style.display = 'none';
                this.loadFiles(this.currentPath); // Refresh the file list
                this.selectedFiles = []; // Clear selection
                this.updateToolbar();
            }
        } catch (error) {
            this.showError(`Failed to ${operation} items: ` + error.message);
        }
    }

    async deleteFile(path) {
        if (confirm(`Are you sure you want to delete "${path.split('/').pop()}"?`)) {
            try {
                const response = await fetch('/api/delete', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ path: path })
                });

                if (response.status === 401) {
                    this.handleAuthError();
                    return;
                }

                const data = await response.json();

                if (data.error) {
                    this.showError(data.error);
                } else {
                    this.showMessage('Deleted successfully');
                    this.loadFiles(this.currentPath);
                }
            } catch (error) {
                this.showError('Failed to delete: ' + error.message);
            }
        }
    }

    toggleSelectFile(element) {
        element.classList.toggle('selected');

        const path = element.dataset.path;
        const index = this.selectedFiles.indexOf(path);

        if (element.classList.contains('selected')) {
            if (index === -1) this.selectedFiles.push(path);
        } else {
            if (index !== -1) this.selectedFiles.splice(index, 1);
        }

        this.updateToolbar();
    }

    selectAllFiles() {
        const items = document.querySelectorAll('.file-item:not(.selected)');
        items.forEach(item => {
            if (!item.querySelector('.file-name').textContent.startsWith('..')) {
                item.classList.add('selected');
                this.selectedFiles.push(item.dataset.path);
            }
        });

        this.updateToolbar();
    }

    updateToolbar() {
        const count = this.selectedFiles.length;
        document.getElementById('download-selected').disabled = count === 0;
        document.getElementById('delete-selected').disabled = count === 0;
        document.getElementById('compress-selected').disabled = count === 0;
        document.getElementById('copy-selected').disabled = count === 0;
        document.getElementById('move-selected').disabled = count === 0;
    }

    async downloadSelectedFiles() {
        if (this.selectedFiles.length === 0) return;

        // For multiple files, we'd typically create a zip, but for now we'll handle single files
        if (this.selectedFiles.length === 1) {
            window.location.href = `/api/download/${encodeURIComponent(this.selectedFiles[0])}`;
        } else {
            // Create a zip of selected files
            try {
                const response = await fetch('/api/compress', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        paths: this.selectedFiles,
                        destination: this.currentPath,
                        archive_name: 'selected_files.zip'
                    })
                });

                if (response.status === 401) {
                    this.handleAuthError();
                    return;
                }

                const data = await response.json();

                if (data.error) {
                    this.showError(data.error);
                } else {
                    this.showMessage('Archive created successfully');
                    this.loadFiles(this.currentPath);
                    // Download the archive
                    setTimeout(() => {
                        window.location.href = `/api/download/${encodeURIComponent(data.archive.path)}`;
                    }, 1000);
                }
            } catch (error) {
                this.showError('Failed to create archive: ' + error.message);
            }
        }
    }

    async deleteSelectedFiles() {
        if (this.selectedFiles.length === 0) return;

        if (confirm(`Are you sure you want to delete ${this.selectedFiles.length} item(s)?`)) {
            try {
                const deletePromises = this.selectedFiles.map(async path => {
                    const response = await fetch('/api/delete', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({ path: path })
                    });

                    if (response.status === 401) {
                        this.handleAuthError();
                        return { error: 'Authentication error' };
                    }

                    return await response.json();
                });

                const results = await Promise.all(deletePromises);
                const errors = results.filter(r => r.error);

                if (errors.length > 0) {
                    this.showError(`Failed to delete some items: ${errors[0].error}`);
                } else {
                    this.showMessage('Selected items deleted successfully');
                }
                this.loadFiles(this.currentPath);
            } catch (error) {
                this.showError('Failed to delete items: ' + error.message);
            }
        }
    }

    async compressSelectedFiles() {
        if (this.selectedFiles.length === 0) return;

        const archiveName = prompt('Enter archive name:', 'archive.zip');
        if (archiveName) {
            try {
                const response = await fetch('/api/compress', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        paths: this.selectedFiles,
                        destination: this.currentPath,
                        archive_name: archiveName
                    })
                });

                if (response.status === 401) {
                    this.handleAuthError();
                    return;
                }

                const data = await response.json();

                if (data.error) {
                    this.showError(data.error);
                } else {
                    this.showMessage('Files compressed successfully');
                    this.loadFiles(this.currentPath);
                }
            } catch (error) {
                this.showError('Failed to compress files: ' + error.message);
            }
        }
    }

    handleUpload() {
        const formData = new FormData(document.getElementById('upload-form'));
        formData.append('path', this.currentPath);

        fetch('/api/upload', {
            method: 'POST',
            body: formData
        })
            .then(response => {
                if (response.status === 401) {
                    this.handleAuthError();
                    return;
                }
                return response.json();
            })
            .then(data => {
                if (data && data.error) {
                    this.showError(data.error);
                } else if (data) {
                    this.showMessage('File uploaded successfully');
                    document.getElementById('upload-modal').style.display = 'none';
                    document.getElementById('upload-form').reset();
                    this.loadFiles(this.currentPath);
                }
            })
            .catch(error => {
                this.showError('Upload failed: ' + error.message);
            });
    }

    async handleFileDrop(files) {
        const formData = new FormData();
        formData.append('path', this.currentPath);

        for (let i = 0; i < files.length; i++) {
            formData.append('file', files[i], files[i].name);
        }

        try {
            const response = await fetch('/api/upload', {
                method: 'POST',
                body: formData
            });

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (data.error) {
                this.showError(data.error);
            } else {
                this.showMessage(`${files.length} file(s) uploaded successfully`);
                this.loadFiles(this.currentPath);
            }
        } catch (error) {
            this.showError('Upload failed: ' + error.message);
        }
    }

    async createFolder() {
        const formData = new FormData(document.getElementById('folder-form'));
        const name = formData.get('name');
        const path = formData.get('path');

        try {
            const response = await fetch('/api/create_folder', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ path: path, name: name })
            });

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (data.error) {
                this.showError(data.error);
            } else {
                this.showMessage('Folder created successfully');
                document.getElementById('folder-modal').style.display = 'none';
                document.getElementById('folder-form').reset();
                this.loadFiles(this.currentPath);
            }
        } catch (error) {
            this.showError('Failed to create folder: ' + error.message);
        }
    }

    showSearchModal() {
        // Create search modal if it doesn't exist
        if (!document.getElementById('search-modal')) {
            this.createSearchModal();
        }

        document.getElementById('search-modal').style.display = 'block';
        document.getElementById('search-input').focus();
    }

    createSearchModal() {
        const modal = document.createElement('div');
        modal.id = 'search-modal';
        modal.className = 'modal';
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3>Search Files</h3>
                    <span class="close">&times;</span>
                </div>
                <div class="modal-body">
                    <div class="search-container">
                        <input type="text" id="search-input" placeholder="Enter search term..." style="width: 100%; padding: 10px; margin-bottom: 15px; background-color: var(--darker-bg); border: 1px solid var(--border-color); border-radius: 4px; color: var(--text-primary);">
                        <div class="search-options">
                            <label style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px;">
                                <input type="checkbox" id="search-hidden"> Include hidden files
                            </label>
                            <label style="display: flex; align-items: center; gap: 8px;">
                                <input type="checkbox" id="search-subdirs"> Search in subdirectories
                            </label>
                        </div>
                    </div>
                    <div id="search-results">
                        <div class="loading">Enter a search term to begin</div>
                    </div>
                </div>
                <div class="modal-footer">
                    <button id="search-start-btn">Search</button>
                    <button class="cancel">Cancel</button>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        // Add event listeners to the new modal
        document.getElementById('search-start-btn').addEventListener('click', () => {
            this.performSearch();
        });

        document.getElementById('search-input').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.performSearch();
            }
        });

        document.querySelectorAll('#search-modal .close, #search-modal .cancel').forEach(el => {
            el.addEventListener('click', () => {
                el.closest('.modal').style.display = 'none';
            });
        });

        // Close modal when clicking outside
        document.getElementById('search-modal').addEventListener('click', (e) => {
            if (e.target === document.getElementById('search-modal')) {
                document.getElementById('search-modal').style.display = 'none';
            }
        });
    }

    async performSearch() {
        const query = document.getElementById('search-input').value.trim();
        const includeHidden = document.getElementById('search-hidden').checked;
        const searchSubdirs = document.getElementById('search-subdirs').checked;

        if (!query) {
            this.showError('Please enter a search term');
            return;
        }

        try {
            const params = new URLSearchParams({
                q: query,
                path: this.currentPath
            });

            if (includeHidden) params.append('show_hidden', 'true');

            const response = await fetch(`/api/search?${params}`);

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (data.error) {
                this.showError(data.error);
                return;
            }

            this.displaySearchResults(data.results);
        } catch (error) {
            this.showError('Search failed: ' + error.message);
        }
    }

    displaySearchResults(results) {
        const resultsContainer = document.getElementById('search-results');

        if (results.length === 0) {
            resultsContainer.innerHTML = '<div class="loading">No results found</div>';
            return;
        }

        let html = '<div class="file-list-header"><div class="col-icon"></div><div class="col-name">Name</div><div class="col-size">Size</div><div class="col-modified">Modified</div><div class="col-actions">Actions</div></div>';
        html += '<div id="search-results-list">';

        results.forEach(file => {
            const icon = file.is_dir ? 'fa-folder' : this.getFileIcon(file.mime_type);
            const size = file.is_dir ? '-' : this.formatFileSize(file.size);

            html += `
                <div class="file-item ${file.is_dir ? 'directory' : 'file'}" data-path="${file.path}">
                    <div class="file-icon"><i class="fas ${icon}"></i></div>
                    <div class="file-name" onclick="stackPanel.openSearchResult('${file.path}')">${file.name}</div>
                    <div class="file-size">${size}</div>
                    <div class="file-modified">${file.modified}</div>
                    <div class="file-actions">
                        ${file.is_dir ? '' : `<button onclick="stackPanel.previewFile('${file.path}')" title="Preview"><i class="fas fa-eye"></i></button>`}
                        <button onclick="stackPanel.renameFile('${file.path}')" title="Rename"><i class="fas fa-edit"></i></button>
                        <button onclick="stackPanel.showPermissionsModal('${file.path}')" title="Permissions"><i class="fas fa-lock"></i></button>
                        <button onclick="stackPanel.deleteFile('${file.path}')" title="Delete"><i class="fas fa-trash"></i></button>
                    </div>
                </div>
            `;
        });

        html += '</div>';
        resultsContainer.innerHTML = html;
    }

    openSearchResult(path) {
        // Navigate to the directory containing the file, or open the file
        if (path.startsWith(this.currentPath)) {
            // If it's in the current directory, just load current path
            this.loadFiles(this.currentPath);
        } else {
            // Navigate to the parent directory of the found item
            const parentDir = path.substring(0, path.lastIndexOf('/'));
            this.loadFiles(parentDir || '/');
        }

        // Close the search modal
        document.getElementById('search-modal').style.display = 'none';
    }

    getFileIcon(mimeType) {
        if (mimeType.includes('image')) return 'fa-file-image';
        if (mimeType.includes('video')) return 'fa-file-video';
        if (mimeType.includes('audio')) return 'fa-file-audio';
        if (mimeType.includes('pdf')) return 'fa-file-pdf';
        if (mimeType.includes('zip') || mimeType.includes('compressed')) return 'fa-file-archive';
        if (mimeType.includes('text') || mimeType.includes('json') || mimeType.includes('xml')) return 'fa-file-code';
        if (mimeType.includes('msword') || mimeType.includes('spreadsheet') || mimeType.includes('presentation')) return 'fa-file-word';
        return 'fa-file';
    }

    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    async updateServerInfo() {
        try {
            const response = await fetch('/api/server-info');

            if (response.status === 401) {
                this.handleAuthError();
                return;
            }

            const data = await response.json();

            if (data.error) {
                console.error('Error fetching server info:', data.error);
                return;
            }

            document.getElementById('cpu').textContent = data.cpu;
            document.getElementById('ram').textContent = data.memory;
            document.getElementById('disk').textContent = data.disk;
        } catch (error) {
            console.error('Error fetching server info:', error);
        }
    }

    showMessage(message) {
        // Create a temporary message element
        const msgDiv = document.createElement('div');
        msgDiv.textContent = message;
        msgDiv.style.position = 'fixed';
        msgDiv.style.top = '20px';
        msgDiv.style.right = '20px';
        msgDiv.style.padding = '10px 20px';
        msgDiv.style.background = 'var(--primary-color)';
        msgDiv.style.color = 'white';
        msgDiv.style.borderRadius = '4px';
        msgDiv.style.zIndex = '1001';
        msgDiv.style.boxShadow = '0 2px 10px rgba(0,0,0,0.2)';

        document.body.appendChild(msgDiv);

        setTimeout(() => {
            document.body.removeChild(msgDiv);
        }, 3000);
    }

    showError(message) {
        // Create a temporary error message element
        const msgDiv = document.createElement('div');
        msgDiv.textContent = message;
        msgDiv.style.position = 'fixed';
        msgDiv.style.top = '20px';
        msgDiv.style.right = '20px';
        msgDiv.style.padding = '10px 20px';
        msgDiv.style.background = 'var(--danger-color)';
        msgDiv.style.color = 'white';
        msgDiv.style.borderRadius = '4px';
        msgDiv.style.zIndex = '1001';
        msgDiv.style.boxShadow = '0 2px 10px rgba(0,0,0,0.2)';

        document.body.appendChild(msgDiv);

        setTimeout(() => {
            document.body.removeChild(msgDiv);
        }, 5000);
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.stackPanel = new StackPanelFileManager();
});