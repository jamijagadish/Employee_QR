import { firebaseSettings, db } from './firebase-config.js';
import { doc, setDoc, deleteDoc, onSnapshot, collection, getDoc } from 'firebase/firestore';

class EmployeeQRManager {
    constructor() {
        this.qrPayloadPrefix = 'EMPQR:';
        this.localStorageKey = 'employees';
        this.employeePath = 'employeesById';
        this.firebaseSettings = firebaseSettings;
        this.firebase = { doc, setDoc, deleteDoc, onSnapshot, collection, getDoc };
        this.db = db;
        this.employees = this.loadEmployees();
        this.lastLookupValue = '';
        this.mediaStream = null;
        this.scanAnimationFrame = null;
        this.isCameraScanning = false;
        this.init().catch((error) => {
            console.error('App initialization failed:', error);
            this.renderEmployeeList();
            this.renderUploadPlaceholder();
            this.showToast('App initialization failed.', 'error');
        });
    }

    loadEmployees() {
        try {
            const stored = JSON.parse(localStorage.getItem(this.localStorageKey)) || {};
            return this.normalizeEmployees(stored);
        } catch (error) {
            return {};
        }
    }

    normalizeEmployees(records) {
        const employees = {};
        Object.entries(records || {}).forEach(([empId, employee]) => {
            if (!employee || typeof employee !== 'object') {
                return;
            }

            const id = String(employee.empId || empId || '').trim();
            if (!id) {
                return;
            }

            employees[id] = this.buildEmployeeRecord(id, employee);
        });
        return employees;
    }

    saveToLocalStorage() {
        localStorage.setItem(this.localStorageKey, JSON.stringify(this.employees));
    }

    async init() {
        this.bindEvents();
        await this.initializeFirebase();
        this.renderEmployeeList();
        this.renderUploadPlaceholder();
        this.renderEmployeeFromCurrentUrl();
    }

    bindEvents() {
        document.getElementById('employeeForm').addEventListener('submit', async (event) => {
            event.preventDefault();
            await this.addEmployee();
        });
        document.getElementById('editForm').addEventListener('submit', async (event) => {
            event.preventDefault();
            await this.updateEmployee();
        });
        document.getElementById('qrUpload').addEventListener('change', (event) => this.handleQRUpload(event));
        document.getElementById('startScanBtn').addEventListener('click', () => this.startCameraScan());
        document.getElementById('stopScanBtn').addEventListener('click', () => this.stopCameraScan());
        ['empPhone', 'editPhone'].forEach((inputId) => {
            document.getElementById(inputId).addEventListener('input', (event) => {
                event.target.value = this.sanitizePhoneNumber(event.target.value);
            });
        });
    }

    async initializeFirebase() {
        if (!this.firebaseSettings.enabled) {
            return false;
        }

        try {

            await new Promise((resolve) => {
                this.firebase.onSnapshot(
                    this.firebase.collection(this.db, this.employeePath),
                    (snapshot) => {
                        const employees = {};

                        snapshot.forEach((doc) => {
                            const employee = doc.data();
                            if (!employee || typeof employee !== 'object') {
                                return;
                            }

                            const empId = String(employee.empId || decodeURIComponent(doc.id)).trim();
                            if (!empId) {
                                return;
                            }

                            employees[empId] = this.buildEmployeeRecord(empId, employee);
                        });

                        this.employees = employees;
                        this.saveToLocalStorage();
                        this.renderEmployeeList();
                        this.refreshLookupResult();
                        resolve();
                    },
                    (error) => {
                        console.error('Firebase sync failed:', error);
                        this.showToast('Firebase sync failed. Using local data.', 'error');
                        resolve();
                    }
                );
            });

            return true;
        } catch (error) {
            console.error('Firebase initialization failed:', error);
            this.showToast('Firebase connection failed. Using local data.', 'error');
            return false;
        }
    }

    sanitizePhoneNumber(value) {
        return String(value || '').replace(/\D/g, '').slice(0, 10);
    }

    validatePhoneNumber(phone) {
        if (phone && !/^\d{10}$/.test(phone)) {
            this.showToast('Phone number must be exactly 10 digits.', 'error');
            return false;
        }

        return true;
    }

    buildEmployeeRecord(empId, employee) {
        return {
            empId,
            name: String(employee.name || '').trim() || '-',
            department: String(employee.department || '').trim() || '-',
            email: String(employee.email || '').trim() || '-',
            phone: this.sanitizePhoneNumber(employee.phone || ''),
            updatedAt: employee.updatedAt || new Date().toISOString()
        };
    }

    async saveEmployee(empId, employee) {
        const record = this.buildEmployeeRecord(empId, employee);

        if (this.firebase && this.db) {
            const key = encodeURIComponent(empId);
            try {
                await this.firebase.setDoc(this.firebase.doc(this.db, this.employeePath, key), record);
            } catch (error) {
                console.error('Firebase save error:', error);
                this.showToast('Saved locally, but Firebase sync failed. Please check your Firebase Database Rules.', 'error');
            }
        }

        this.employees[empId] = record;
        this.saveToLocalStorage();
        this.renderEmployeeList();
        this.refreshLookupResult();
    }

    async deleteEmployeeRecord(empId) {
        if (this.firebase && this.db) {
            const key = encodeURIComponent(empId);
            try {
                await this.firebase.deleteDoc(this.firebase.doc(this.db, this.employeePath, key));
            } catch (error) {
                console.error('Firebase delete error:', error);
                this.showToast('Deleted locally, but Firebase sync failed. Please check your Firebase Database Rules.', 'error');
            }
        }

        delete this.employees[empId];
        this.saveToLocalStorage();
        this.renderEmployeeList();
        this.refreshLookupResult();
    }

    async addEmployee() {
        const empId = document.getElementById('empId').value.trim();
        const empName = document.getElementById('empName').value.trim();
        const empDept = document.getElementById('empDept').value.trim();
        const empEmail = document.getElementById('empEmail').value.trim();
        const empPhone = this.sanitizePhoneNumber(document.getElementById('empPhone').value);

        if (!empId || !empName || !empDept || !empEmail) {
            this.showToast('Please fill all required fields.', 'error');
            return;
        }

        if (!this.validatePhoneNumber(empPhone)) {
            document.getElementById('empPhone').focus();
            return;
        }

        if (this.employees[empId]) {
            this.showToast('Employee ID already exists.', 'error');
            return;
        }

        try {
            await this.saveEmployee(empId, {
                name: empName,
                department: empDept,
                email: empEmail,
                phone: empPhone
            });
            this.clearForm();
            this.showToast('Employee added successfully.', 'success');
        } catch (error) {
            console.error('Employee add failed:', error);
            this.showToast('Employee could not be saved.', 'error');
        }
    }

    getEmployeeIdFromSearchParams(searchParams) {
        const employeeId = searchParams.get('employeeId') || searchParams.get('empId') || searchParams.get('id');
        return employeeId ? employeeId.trim() : '';
    }

    buildEmployeeLookupUrl(empId) {
        const currentUrl = window.location && /^https?:$/.test(window.location.protocol) ? window.location.href : '';
        const baseUrl = this.firebaseSettings.publicAppUrl || currentUrl;

        if (!baseUrl) {
            return empId;
        }

        try {
            const url = new URL(baseUrl, currentUrl || undefined);
            url.search = '';
            url.hash = '';
            url.searchParams.set('employeeId', empId);
            return url.toString();
        } catch (error) {
            return empId;
        }
    }

    extractEmployeeIdFromUrl(value) {
        try {
            const url = new URL(value);
            return this.getEmployeeIdFromSearchParams(url.searchParams);
        } catch (error) {
            return '';
        }
    }

    renderEmployeeFromCurrentUrl() {
        if (!window.location || !window.location.search) {
            return;
        }

        const currentUrl = new URL(window.location.href);
        if (!this.getEmployeeIdFromSearchParams(currentUrl.searchParams)) {
            return;
        }

        this.setScanStatus('Live employee QR link opened. Latest details neeche dikh rahe hain.', 'success');
        this.renderLookupResult(window.location.href);
        document.getElementById('scanResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    shouldUseLiveQrPayload() {
        return Boolean(this.firebase && this.db && this.firebaseSettings.publicAppUrl);
    }

    buildReadableEmployeePayload(empId) {
        const employee = this.employees[empId];

        if (!employee) {
            return empId;
        }

        return [
            'BEGIN:VCARD',
            'VERSION:3.0',
            `N:${employee.name};;;;`,
            `FN:${employee.name}`,
            `ORG:${employee.department}`,
            'TITLE:Employee',
            `EMAIL;TYPE=INTERNET:${employee.email}`,
            `TEL;TYPE=CELL:${employee.phone || ''}`,
            `NOTE:Employee ID\\: ${empId} | Department\\: ${employee.department}`,
            'END:VCARD'
        ].join('\n');
    }

    buildQRPayload(empId) {
        if (this.shouldUseLiveQrPayload()) {
            return this.buildEmployeeLookupUrl(empId);
        }

        return this.buildReadableEmployeePayload(empId);
    }

    parseVCardPayload(value) {
        const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

        if (!lines.length || lines[0] !== 'BEGIN:VCARD') {
            return null;
        }

        const parsed = {
            empId: '',
            name: '',
            department: '',
            email: '',
            phone: ''
        };

        lines.forEach((line) => {
            const separatorIndex = line.indexOf(':');

            if (separatorIndex === -1) {
                return;
            }

            const rawKey = line.slice(0, separatorIndex).trim().toUpperCase();
            const valuePart = line.slice(separatorIndex + 1).trim().replace(/\\:/g, ':');

            if (rawKey === 'FN') {
                parsed.name = valuePart;
                return;
            }

            if (rawKey === 'ORG') {
                parsed.department = valuePart;
                return;
            }

            if (rawKey.startsWith('EMAIL')) {
                parsed.email = valuePart;
                return;
            }

            if (rawKey.startsWith('TEL')) {
                parsed.phone = valuePart;
                return;
            }

            if (rawKey === 'NOTE') {
                const empIdMatch = valuePart.match(/Employee ID:\s*([^|]+)/i);
                const departmentMatch = valuePart.match(/Department:\s*(.+)$/i);

                if (empIdMatch) {
                    parsed.empId = empIdMatch[1].trim();
                }

                if (departmentMatch && !parsed.department) {
                    parsed.department = departmentMatch[1].trim();
                }
            }
        });

        if (!parsed.empId) {
            return null;
        }

        return {
            empId: parsed.empId,
            embeddedEmployee: this.buildEmployeeRecord(parsed.empId, parsed),
            source: 'vcard'
        };
    }

    parseReadableQRPayload(value) {
        const segments = value.split(/\r?\n|\s+\|\s+/).map((line) => line.trim()).filter(Boolean);
        const fields = { 'employee id': 'empId', name: 'name', department: 'department', email: 'email', phone: 'phone' };
        const parsed = {};

        segments.filter((segment) => segment.toUpperCase() !== 'EMPLOYEE QR').forEach((line) => {
            const separatorIndex = line.indexOf(':');

            if (separatorIndex === -1) {
                return;
            }

            const key = line.slice(0, separatorIndex).trim().toLowerCase();
            const valuePart = line.slice(separatorIndex + 1).trim();

            if (fields[key]) {
                parsed[fields[key]] = valuePart;
            }
        });

        if (!parsed.empId) {
            return null;
        }

        return {
            empId: parsed.empId,
            embeddedEmployee: this.buildEmployeeRecord(parsed.empId, parsed),
            source: 'readable'
        };
    }

    parseQRPayload(rawValue) {
        const value = typeof rawValue === 'string' ? rawValue.trim() : '';

        if (!value) {
            return null;
        }

        const linkedEmployeeId = this.extractEmployeeIdFromUrl(value);
        if (linkedEmployeeId) {
            return { empId: linkedEmployeeId, embeddedEmployee: null, source: 'link' };
        }

        const vCardPayload = this.parseVCardPayload(value);
        if (vCardPayload) {
            return vCardPayload;
        }

        const readablePayload = this.parseReadableQRPayload(value);
        if (readablePayload) {
            return readablePayload;
        }

        if (!value.startsWith(this.qrPayloadPrefix)) {
            return { empId: value, embeddedEmployee: null, source: 'legacy-id' };
        }

        try {
            const payload = JSON.parse(value.slice(this.qrPayloadPrefix.length));
            if (!payload.i) {
                return null;
            }
            return {
                empId: String(payload.i).trim(),
                embeddedEmployee: this.buildEmployeeRecord(String(payload.i).trim(), {
                    name: payload.n || '-',
                    department: payload.d || '-',
                    email: payload.e || '-',
                    phone: payload.p || '',
                    updatedAt: payload.u || ''
                }),
                source: 'embedded'
            };
        } catch (error) {
            return null;
        }
    }

    createQRCanvas(empId, size = 80) {
        const canvas = document.createElement('canvas');

        new window.QRious({
            element: canvas,
            value: this.buildQRPayload(empId),
            size,
            background: '#ffffff',
            foreground: '#1f2937',
            level: 'M'
        });

        return canvas;
    }

    generateQR(empId) {
        const canvas = this.createQRCanvas(empId);
        const employeeItem = document.querySelector(`[data-emp-id="${empId}"] .qr-container`);

        if (!employeeItem) {
            return;
        }

        canvas.className = 'cursor-zoom-in rounded-2xl border-4 border-white bg-white p-1 shadow-lg transition-transform duration-300 hover:scale-105';
        canvas.title = 'Click to view larger QR';
        canvas.addEventListener('click', (event) => {
            event.stopPropagation();
            this.openQRPreview(empId);
        });

        employeeItem.innerHTML = '';
        employeeItem.appendChild(canvas);
    }

    openQRPreview(empId) {
        const employee = this.employees[empId];
        const modal = document.getElementById('qrPreviewModal');
        const canvasContainer = document.getElementById('qrPreviewCanvas');

        if (!employee || !modal || !canvasContainer) {
            return;
        }

        document.getElementById('qrPreviewTitle').textContent = `${employee.name} QR Code`;
        document.getElementById('qrPreviewMeta').textContent = `Employee ID: ${empId} - Live QR`;

        const largeCanvas = this.createQRCanvas(empId, 320);
        largeCanvas.className = 'h-auto w-full max-w-[320px] rounded-3xl bg-white p-4 shadow-2xl';

        canvasContainer.innerHTML = '';
        canvasContainer.appendChild(largeCanvas);
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    closeQRPreview(event) {
        if (event && event.target !== event.currentTarget) {
            return;
        }

        const modal = document.getElementById('qrPreviewModal');
        const canvasContainer = document.getElementById('qrPreviewCanvas');

        if (!modal || !canvasContainer) {
            return;
        }

        canvasContainer.innerHTML = '';
        modal.classList.remove('flex');
        modal.classList.add('hidden');
    }

    downloadEmployeeQR(empId) {
        if (!this.employees[empId]) {
            this.showToast('Employee not found for QR download.', 'error');
            return;
        }

        const downloadLink = document.createElement('a');
        const qrCanvas = this.createQRCanvas(empId, 320);

        downloadLink.href = qrCanvas.toDataURL('image/png');
        downloadLink.download = `${empId}-qr.png`;
        downloadLink.click();
        this.showToast('Live QR downloaded successfully.', 'success');
    }

    async deleteEmployee(empId) {
        const employee = this.employees[empId];

        if (!employee) {
            this.showToast('Employee not found for deletion.', 'error');
            return;
        }

        if (!window.confirm(`Delete ${employee.name} (${empId})?`)) {
            return;
        }

        try {
            await this.deleteEmployeeRecord(empId);

            if (document.getElementById('editEmpId').value === empId) {
                this.closeModal();
            }

            this.showToast('Employee deleted successfully.', 'success');
        } catch (error) {
            console.error('Employee delete failed:', error);
            this.showToast('Employee could not be deleted.', 'error');
        }
    }

    formatUpdatedAt(value) {
        if (!value) {
            return '-';
        }

        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString();
    }

    renderEmployeeList() {
        const listContainer = document.getElementById('employeeList');
        const employeeIds = Object.keys(this.employees);

        document.getElementById('empCount').textContent = employeeIds.length;
        listContainer.innerHTML = '';

        if (employeeIds.length === 0) {
            listContainer.innerHTML = `
                <div class="rounded-2xl border-2 border-dashed border-gray-200 bg-white/80 p-6 text-center text-gray-500">
                    No employees added yet.
                </div>
            `;
            return;
        }

        employeeIds.sort((a, b) => a.localeCompare(b)).forEach((empId) => {
            const emp = this.employees[empId];
            const div = document.createElement('div');

            div.className = 'group cursor-pointer rounded-2xl border-2 border-gray-100 bg-gradient-to-r from-gray-50 to-blue-50 p-6 transition-all duration-300 hover:scale-[1.02] hover:border-indigo-300 hover:shadow-xl';
            div.dataset.empId = empId;
            div.innerHTML = `
                <div class="flex items-start justify-between">
                    <div class="flex-1">
                        <h4 class="mb-1 text-xl font-bold text-gray-800 transition-colors group-hover:text-indigo-600">${emp.name}</h4>
                        <p class="mb-2 text-sm font-semibold text-indigo-600">ID: ${empId}</p>
                        <p class="mb-1 text-gray-600"><span class="font-medium">Dept:</span> ${emp.department}</p>
                        <p class="text-sm text-gray-500">Updated: ${this.formatUpdatedAt(emp.updatedAt)}</p>
                        <div class="mt-4 flex flex-wrap gap-3">
                            <button type="button" class="download-qr-btn rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-md transition-all hover:-translate-y-0.5 hover:bg-slate-800">Download QR</button>
                            <button type="button" class="delete-employee-btn rounded-xl bg-red-500 px-4 py-2 text-sm font-semibold text-white shadow-md transition-all hover:-translate-y-0.5 hover:bg-red-600">Delete</button>
                        </div>
                    </div>
                    <div class="qr-container ml-4 flex-shrink-0 opacity-0 transition-all duration-300 group-hover:opacity-100"></div>
                </div>
            `;

            div.addEventListener('click', () => this.showEmployeeDetails(empId));
            div.querySelector('.download-qr-btn').addEventListener('click', (event) => {
                event.stopPropagation();
                this.downloadEmployeeQR(empId);
            });
            div.querySelector('.delete-employee-btn').addEventListener('click', async (event) => {
                event.stopPropagation();
                await this.deleteEmployee(empId);
            });

            listContainer.appendChild(div);
            this.generateQR(empId);
        });
    }

    showEmployeeDetails(empId) {
        const emp = this.employees[empId];
        const modal = document.getElementById('employeeModal');

        if (!emp || !modal) {
            this.showToast('Employee not found.', 'error');
            return;
        }

        document.getElementById('editEmpId').value = empId;
        document.getElementById('editName').value = emp.name;
        document.getElementById('editDept').value = emp.department;
        document.getElementById('editEmail').value = emp.email;
        document.getElementById('editPhone').value = emp.phone;
        document.getElementById('modalTitle').textContent = `Edit ${emp.name}`;
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    async updateEmployee() {
        const empId = document.getElementById('editEmpId').value;
        const emp = this.employees[empId];
        const updatedPhone = this.sanitizePhoneNumber(document.getElementById('editPhone').value);

        if (!emp) {
            this.showToast('Employee not found.', 'error');
            return;
        }

        if (!this.validatePhoneNumber(updatedPhone)) {
            document.getElementById('editPhone').focus();
            return;
        }

        try {
            await this.saveEmployee(empId, {
                name: document.getElementById('editName').value.trim(),
                department: document.getElementById('editDept').value.trim(),
                email: document.getElementById('editEmail').value.trim(),
                phone: updatedPhone,
                updatedAt: new Date().toISOString()
            });
            this.closeModal();
            this.showToast('Employee updated successfully.', 'success');
        } catch (error) {
            console.error('Employee update failed:', error);
            this.showToast('Employee could not be updated.', 'error');
        }
    }

    clearForm() {
        document.getElementById('employeeForm').reset();
    }

    closeModal() {
        const modal = document.getElementById('employeeModal');
        modal.classList.remove('flex');
        modal.classList.add('hidden');
    }

    showToast(message, type = 'info') {
        const toast = document.createElement('div');
        const backgroundClass = type === 'success' ? 'bg-green-500' : 'bg-red-500';

        toast.className = `fixed right-4 top-4 z-50 translate-x-full rounded-2xl ${backgroundClass} p-6 font-semibold text-white shadow-2xl transition-all duration-300`;
        toast.textContent = message;
        document.body.appendChild(toast);

        setTimeout(() => toast.classList.remove('translate-x-full'), 100);
        setTimeout(() => {
            toast.classList.add('translate-x-full');
            setTimeout(() => {
                if (toast.parentNode) {
                    document.body.removeChild(toast);
                }
            }, 300);
        }, 3000);
    }

    renderUploadPlaceholder() {
        const preview = document.getElementById('uploadPreview');
        const resultDiv = document.getElementById('scanResult');

        preview.classList.add('hidden');
        preview.removeAttribute('src');
        this.setScanStatus('Start camera scan or upload a QR image.');
        resultDiv.innerHTML = `
            <div class="rounded-3xl border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center text-slate-600 shadow-inner">
                Upload an employee QR image to view details.
            </div>
        `;
    }

    setScanStatus(message, type = 'info') {
        const status = document.getElementById('scanStatus');

        if (!status) {
            return;
        }

        const typeClasses = {
            info: 'border-slate-200 bg-slate-50 text-slate-600',
            success: 'border-green-200 bg-green-50 text-green-700',
            error: 'border-red-200 bg-red-50 text-red-700'
        };

        status.className = `w-full max-w-md rounded-2xl border px-4 py-3 text-center text-sm font-medium ${typeClasses[type] || typeClasses.info}`;
        status.textContent = message;
    }

    async startCameraScan() {
        if (this.isCameraScanning) {
            return;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            this.setScanStatus('Camera access is not supported in this browser.', 'error');
            this.showToast('Camera access is not supported in this browser.', 'error');
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' } },
                audio: false
            });

            const video = document.getElementById('qrVideo');
            const preview = document.getElementById('uploadPreview');

            preview.classList.add('hidden');
            preview.removeAttribute('src');
            video.srcObject = stream;
            await video.play();

            this.mediaStream = stream;
            this.isCameraScanning = true;

            document.getElementById('cameraPanel').classList.remove('hidden');
            document.getElementById('startScanBtn').classList.add('hidden');
            document.getElementById('stopScanBtn').classList.remove('hidden');
            this.setScanStatus('Camera ready. QR code ko frame ke andar layein.', 'info');
            this.scanCameraFrame();
        } catch (error) {
            this.setScanStatus('Camera open nahi ho paya. Permission allow karke phir try karein.', 'error');
            this.showToast('Camera access denied or unavailable.', 'error');
        }
    }

    stopCameraScan() {
        this.isCameraScanning = false;

        if (this.scanAnimationFrame) {
            cancelAnimationFrame(this.scanAnimationFrame);
            this.scanAnimationFrame = null;
        }

        if (this.mediaStream) {
            this.mediaStream.getTracks().forEach((track) => track.stop());
            this.mediaStream = null;
        }

        const video = document.getElementById('qrVideo');
        video.pause();
        video.srcObject = null;

        document.getElementById('cameraPanel').classList.add('hidden');
        document.getElementById('startScanBtn').classList.remove('hidden');
        document.getElementById('stopScanBtn').classList.add('hidden');
        this.setScanStatus('Camera scan stopped. Aap upload bhi use kar sakte hain.', 'info');
    }

    scanCameraFrame() {
        if (!this.isCameraScanning) {
            return;
        }

        const video = document.getElementById('qrVideo');
        const canvas = document.getElementById('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });

        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0 && video.videoHeight > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = window.jsQR(imageData.data, imageData.width, imageData.height);

            if (code) {
                this.stopCameraScan();
                this.setScanStatus('QR scan successful. Employee details neeche dikh rahe hain.', 'success');
                this.renderLookupResult(code.data);
                this.showToast('QR scanned successfully.', 'success');
                return;
            }
        }

        this.scanAnimationFrame = requestAnimationFrame(() => this.scanCameraFrame());
    }

    handleQRUpload(event) {
        const input = event.target;
        const file = input.files[0];

        if (!file) {
            return;
        }

        if (this.isCameraScanning) {
            this.stopCameraScan();
        }

        if (!file.type.startsWith('image/')) {
            this.renderUploadError('Please upload a valid image file.');
            input.value = '';
            return;
        }

        const reader = new FileReader();

        reader.onload = () => {
            const img = new Image();

            img.onload = () => {
                const preview = document.getElementById('uploadPreview');
                const canvas = document.getElementById('canvas');
                const ctx = canvas.getContext('2d');

                preview.src = reader.result;
                preview.classList.remove('hidden');
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = window.jsQR(imageData.data, imageData.width, imageData.height);

                if (code) {
                    this.setScanStatus('QR image scan successful. Employee details neeche dikh rahe hain.', 'success');
                    this.renderLookupResult(code.data);
                } else {
                    this.renderUploadError('No QR code found in the uploaded image.');
                }

                input.value = '';
            };

            img.onerror = () => {
                this.renderUploadError('Could not read the selected image.');
                input.value = '';
            };

            img.src = reader.result;
        };

        reader.onerror = () => {
            this.renderUploadError('The selected file could not be loaded.');
            input.value = '';
        };

        reader.readAsDataURL(file);
    }

    renderUploadError(message) {
        this.setScanStatus(message, 'error');
        document.getElementById('scanResult').innerHTML = `
            <div class="rounded-3xl border-4 border-red-200 bg-gradient-to-r from-red-50 to-rose-50 p-8 shadow-xl">
                <div class="text-center">
                    <h3 class="mb-2 text-2xl font-bold text-red-800">Upload Error</h3>
                    <p class="text-lg text-red-600">${message}</p>
                </div>
            </div>
        `;
    }

    refreshLookupResult() {
        if (!this.lastLookupValue) {
            return;
        }

        this.renderLookupResult(this.lastLookupValue, { remember: false });
    }

    renderLookupResult(rawValue, options = {}) {
        if (options.remember !== false) {
            this.lastLookupValue = rawValue;
        }

        const parsed = this.parseQRPayload(rawValue);

        if (!parsed) {
            this.renderUploadError('QR payload is invalid or unreadable.');
            return;
        }

        this.setScanStatus('Fetching employee data from database...', 'info');

        const localEmployee = this.employees[parsed.empId];
        const employee = localEmployee || parsed.embeddedEmployee;
        const isSnapshotFallback = !localEmployee && ['embedded', 'readable'].includes(parsed.source);

        if (employee) {
            this.displayEmployeeLookup(parsed.empId, employee, parsed.source, isSnapshotFallback, localEmployee);
            return;
        }

        if (parsed.source === 'link' && this.firebase && this.db) {
            this.fetchEmployeeFromFirestore(parsed.empId).then(emp => {
                if (emp) {
                    this.displayEmployeeLookup(parsed.empId, emp, 'link', false, false);
                    this.setScanStatus('Live employee QR loaded from database.', 'success');
                } else {
                    this.renderEmployeeNotFound(parsed);
                }
            }).catch(err => {
                console.error('Firestore fetch error:', err);
                this.renderEmployeeNotFound(parsed);
            });
            return;
        }

        this.renderEmployeeNotFound(parsed);
    }

    async fetchEmployeeFromFirestore(empId) {
        try {
            const key = encodeURIComponent(empId);
            const docRef = this.firebase.doc(this.db, this.employeePath, key);
            const docSnap = await this.firebase.getDoc(docRef);
            if (docSnap.exists()) {
                return this.buildEmployeeRecord(empId, docSnap.data());
            }
            return null;
        } catch (error) {
            console.error('Error fetching employee from Firestore:', error);
            return null;
        }
    }

    displayEmployeeLookup(empId, employee, source, isSnapshotFallback, localEmployee) {
        const sourceBadge = isSnapshotFallback
            ? `
                <div class="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
                    Live record current browser mein nahi mila, isliye QR ke andar stored snapshot dikhaya ja raha hai.
                </div>
            `
            : source === 'link'
                ? `
                    <div class="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
                        This QR is a live employee link. Future edits Firebase se isi same QR par reflect honge.
                    </div>
                `
                : '';

        document.getElementById('scanResult').innerHTML = `
            <div class="rounded-3xl border-4 border-green-200 bg-gradient-to-r from-green-50 to-emerald-50 p-8 shadow-xl">
                <div class="mb-4">
                    <h3 class="mb-2 text-2xl font-bold text-green-800">Employee Found</h3>
                    <p class="text-lg font-semibold text-gray-700">ID: ${empId}</p>
                </div>
                ${sourceBadge}
                <div class="space-y-2 text-sm">
                    <p><span class="font-semibold">Name:</span> ${employee.name}</p>
                    <p><span class="font-semibold">Dept:</span> ${employee.department}</p>
                    <p><span class="font-semibold">Email:</span> ${employee.email}</p>
                    <p><span class="font-semibold">Phone:</span> ${employee.phone || '-'}</p>
                    <p class="text-xs text-gray-500">Updated: ${this.formatUpdatedAt(employee.updatedAt)}</p>
                </div>
                <div class="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <button onclick="manager.showEmployeeDetails('${empId}')" ${localEmployee ? '' : 'disabled'} class="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 px-6 py-3 font-semibold text-white shadow-lg transition-all hover:-translate-y-1 hover:from-emerald-600 hover:to-green-700 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0">${localEmployee ? 'Edit Details' : 'Edit Needs Live Record'}</button>
                    <button onclick="manager.downloadEmployeeQR('${empId}')" ${localEmployee ? '' : 'disabled'} class="w-full rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white shadow-lg transition-all hover:-translate-y-1 hover:bg-slate-800 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0">${localEmployee ? 'Download QR' : 'Download Needs Live Record'}</button>
                </div>
            </div>
        `;
    }

    renderEmployeeNotFound(parsed) {
        const notFoundMessage = parsed.source === 'link'
            ? (this.firebase ? `No employee record found in Firebase for ID: ${parsed.empId}.` : 'This live QR link needs Firebase sync or the same saved browser data.')
            : `ID: ${parsed.empId}`;

        this.setScanStatus('Employee not found.', 'error');
        document.getElementById('scanResult').innerHTML = `
            <div class="rounded-3xl border-4 border-red-200 bg-gradient-to-r from-red-50 to-rose-50 p-8 shadow-xl">
                <div class="text-center">
                    <h3 class="mb-2 text-2xl font-bold text-red-800">Employee Not Found</h3>
                    <p class="text-lg text-red-600">${notFoundMessage}</p>
                </div>
            </div>
        `;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.manager = new EmployeeQRManager();
});
