class EmployeeQRManager {
    constructor() {
        this.qrPayloadPrefix = 'EMPQR:';
        this.mediaStream = null;
        this.scanAnimationFrame = null;
        this.isCameraScanning = false;
        this.employees = this.loadEmployees();
        this.init();
    }

    loadEmployees() {
        try {
            return JSON.parse(localStorage.getItem('employees')) || {};
        } catch (error) {
            return {};
        }
    }

    init() {
        this.bindEvents();
        this.renderEmployeeList();
        this.renderUploadPlaceholder();
    }

    bindEvents() {
        document.getElementById('employeeForm').addEventListener('submit', (event) => {
            event.preventDefault();
            this.addEmployee();
        });

        document.getElementById('editForm').addEventListener('submit', (event) => {
            event.preventDefault();
            this.updateEmployee();
        });

        document.getElementById('qrUpload').addEventListener('change', (event) => {
            this.handleQRUpload(event);
        });

        document.getElementById('startScanBtn').addEventListener('click', () => {
            this.startCameraScan();
        });

        document.getElementById('stopScanBtn').addEventListener('click', () => {
            this.stopCameraScan();
        });
    }

    addEmployee() {
        const empId = document.getElementById('empId').value.trim();
        const empName = document.getElementById('empName').value.trim();
        const empDept = document.getElementById('empDept').value.trim();
        const empEmail = document.getElementById('empEmail').value.trim();
        const empPhone = document.getElementById('empPhone').value.trim();

        if (!empId || !empName || !empDept || !empEmail) {
            this.showToast('Please fill all required fields.', 'error');
            return;
        }

        if (this.employees[empId]) {
            this.showToast('Employee ID already exists.', 'error');
            return;
        }

        this.employees[empId] = {
            name: empName,
            department: empDept,
            email: empEmail,
            phone: empPhone,
            updatedAt: new Date().toISOString()
        };

        this.saveToLocalStorage();
        this.renderEmployeeList();
        this.clearForm();
        this.showToast('Employee added successfully.', 'success');
    }

    buildQRPayload(empId) {
        const employee = this.employees[empId];

        if (!employee) {
            return empId;
        }

        return `${this.qrPayloadPrefix}${JSON.stringify({
            i: empId,
            n: employee.name,
            d: employee.department,
            e: employee.email,
            p: employee.phone || '',
            u: employee.updatedAt || ''
        })}`;
    }

    parseQRPayload(rawValue) {
        const value = typeof rawValue === 'string' ? rawValue.trim() : '';

        if (!value) {
            return null;
        }

        if (!value.startsWith(this.qrPayloadPrefix)) {
            return {
                empId: value,
                embeddedEmployee: null,
                source: 'legacy-id'
            };
        }

        try {
            const payload = JSON.parse(value.slice(this.qrPayloadPrefix.length));

            if (!payload.i) {
                return null;
            }

            return {
                empId: String(payload.i).trim(),
                embeddedEmployee: {
                    name: payload.n || '-',
                    department: payload.d || '-',
                    email: payload.e || '-',
                    phone: payload.p || '',
                    updatedAt: payload.u || ''
                },
                source: 'embedded'
            };
        } catch (error) {
            return null;
        }
    }

    createQRCanvas(empId, size = 80) {
        const canvas = document.createElement('canvas');

        new QRious({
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

        if (employeeItem) {
            canvas.className = 'cursor-zoom-in rounded-2xl border-4 border-white bg-white p-1 shadow-lg transition-transform duration-300 hover:scale-105';
            canvas.title = 'Click to view larger QR';
            canvas.addEventListener('click', (event) => {
                event.stopPropagation();
                this.openQRPreview(empId);
            });

            employeeItem.innerHTML = '';
            employeeItem.appendChild(canvas);
        }
    }

    openQRPreview(empId) {
        const employee = this.employees[empId];
        const modal = document.getElementById('qrPreviewModal');
        const canvasContainer = document.getElementById('qrPreviewCanvas');

        if (!employee || !modal || !canvasContainer) {
            return;
        }

        document.getElementById('qrPreviewTitle').textContent = `${employee.name} QR Code`;
        document.getElementById('qrPreviewMeta').textContent = `Employee ID: ${empId}`;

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

        this.showToast('QR downloaded successfully.', 'success');
    }

    deleteEmployee(empId) {
        const employee = this.employees[empId];

        if (!employee) {
            this.showToast('Employee not found for deletion.', 'error');
            return;
        }

        const shouldDelete = window.confirm(`Delete ${employee.name} (${empId})?`);

        if (!shouldDelete) {
            return;
        }

        delete this.employees[empId];
        this.saveToLocalStorage();
        this.renderEmployeeList();

        const editingEmpId = document.getElementById('editEmpId').value;
        if (editingEmpId === empId) {
            this.closeModal();
        }

        this.showToast('Employee deleted successfully.', 'success');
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

        employeeIds.forEach((empId) => {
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
                        <p class="text-sm text-gray-500">Updated: ${new Date(emp.updatedAt).toLocaleString()}</p>
                        <div class="mt-4 flex flex-wrap gap-3">
                            <button type="button"
                                    class="download-qr-btn rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-md transition-all hover:-translate-y-0.5 hover:bg-slate-800">
                                Download QR
                            </button>
                            <button type="button"
                                    class="delete-employee-btn rounded-xl bg-red-500 px-4 py-2 text-sm font-semibold text-white shadow-md transition-all hover:-translate-y-0.5 hover:bg-red-600">
                                Delete
                            </button>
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
            div.querySelector('.delete-employee-btn').addEventListener('click', (event) => {
                event.stopPropagation();
                this.deleteEmployee(empId);
            });

            listContainer.appendChild(div);
            this.generateQR(empId);
        });
    }

    showEmployeeDetails(empId) {
        const emp = this.employees[empId];
        const modal = document.getElementById('employeeModal');

        document.getElementById('editEmpId').value = empId;
        document.getElementById('editName').value = emp.name;
        document.getElementById('editDept').value = emp.department;
        document.getElementById('editEmail').value = emp.email;
        document.getElementById('editPhone').value = emp.phone;
        document.getElementById('modalTitle').textContent = `Edit ${emp.name}`;

        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    updateEmployee() {
        const empId = document.getElementById('editEmpId').value;
        const emp = this.employees[empId];

        emp.name = document.getElementById('editName').value.trim();
        emp.department = document.getElementById('editDept').value.trim();
        emp.email = document.getElementById('editEmail').value.trim();
        emp.phone = document.getElementById('editPhone').value.trim();
        emp.updatedAt = new Date().toISOString();

        this.saveToLocalStorage();
        this.renderEmployeeList();
        this.closeModal();
        this.showToast('Employee updated successfully.', 'success');
    }

    clearForm() {
        document.getElementById('employeeForm').reset();
    }

    closeModal() {
        const modal = document.getElementById('employeeModal');
        modal.classList.remove('flex');
        modal.classList.add('hidden');
    }

    saveToLocalStorage() {
        localStorage.setItem('employees', JSON.stringify(this.employees));
    }

    showToast(message, type = 'info') {
        const toast = document.createElement('div');
        const backgroundClass = type === 'success' ? 'bg-green-500' : 'bg-red-500';

        toast.className = `fixed right-4 top-4 z-50 translate-x-full rounded-2xl ${backgroundClass} p-6 font-semibold text-white shadow-2xl transition-all duration-300`;
        toast.textContent = message;
        document.body.appendChild(toast);

        setTimeout(() => {
            toast.classList.remove('translate-x-full');
        }, 100);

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
                video: {
                    facingMode: { ideal: 'environment' }
                },
                audio: false
            });

            const video = document.getElementById('qrVideo');
            const panel = document.getElementById('cameraPanel');
            const startButton = document.getElementById('startScanBtn');
            const stopButton = document.getElementById('stopScanBtn');
            const preview = document.getElementById('uploadPreview');

            preview.classList.add('hidden');
            preview.removeAttribute('src');
            video.srcObject = stream;

            await video.play();

            this.mediaStream = stream;
            this.isCameraScanning = true;

            panel.classList.remove('hidden');
            startButton.classList.add('hidden');
            stopButton.classList.remove('hidden');

            this.setScanStatus('Camera ready. QR code ko frame ke andar layein.', 'info');
            this.scanCameraFrame();
        } catch (error) {
            this.setScanStatus('Camera open nahi ho paya. Permission allow karke phir try karein.', 'error');
            this.showToast('Camera access denied or unavailable.', 'error');
        }
    }

    stopCameraScan() {
        const video = document.getElementById('qrVideo');
        const panel = document.getElementById('cameraPanel');
        const startButton = document.getElementById('startScanBtn');
        const stopButton = document.getElementById('stopScanBtn');

        this.isCameraScanning = false;

        if (this.scanAnimationFrame) {
            cancelAnimationFrame(this.scanAnimationFrame);
            this.scanAnimationFrame = null;
        }

        if (this.mediaStream) {
            this.mediaStream.getTracks().forEach((track) => track.stop());
            this.mediaStream = null;
        }

        video.pause();
        video.srcObject = null;

        panel.classList.add('hidden');
        startButton.classList.remove('hidden');
        stopButton.classList.add('hidden');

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
            const code = jsQR(imageData.data, imageData.width, imageData.height);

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
                const code = jsQR(imageData.data, imageData.width, imageData.height);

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
        const resultDiv = document.getElementById('scanResult');

        this.setScanStatus(message, 'error');
        resultDiv.innerHTML = `
            <div class="rounded-3xl border-4 border-red-200 bg-gradient-to-r from-red-50 to-rose-50 p-8 shadow-xl">
                <div class="text-center">
                    <h3 class="mb-2 text-2xl font-bold text-red-800">Upload Error</h3>
                    <p class="text-lg text-red-600">${message}</p>
                </div>
            </div>
        `;
    }

    renderLookupResult(empId) {
        const resultDiv = document.getElementById('scanResult');
        const parsed = this.parseQRPayload(empId);

        if (!parsed) {
            this.renderUploadError('QR payload is invalid or unreadable.');
            return;
        }

        const localEmployee = this.employees[parsed.empId];
        const employee = localEmployee || parsed.embeddedEmployee;
        const isEmbeddedFallback = !localEmployee && parsed.source === 'embedded';

        if (employee) {
            const updatedAt = employee.updatedAt ? new Date(employee.updatedAt).toLocaleString() : '-';
            const sourceBadge = isEmbeddedFallback
                ? `
                    <div class="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
                        Local record current browser mein nahi mila, isliye details QR ke andar stored snapshot se dikhayi ja rahi hain.
                    </div>
                `
                : '';

            resultDiv.innerHTML = `
                <div class="rounded-3xl border-4 border-green-200 bg-gradient-to-r from-green-50 to-emerald-50 p-8 shadow-xl">
                    <div class="mb-4">
                        <h3 class="mb-2 text-2xl font-bold text-green-800">Employee Found</h3>
                        <p class="text-lg font-semibold text-gray-700">ID: ${parsed.empId}</p>
                    </div>
                    ${sourceBadge}
                    <div class="space-y-2 text-sm">
                        <p><span class="font-semibold">Name:</span> ${employee.name}</p>
                        <p><span class="font-semibold">Dept:</span> ${employee.department}</p>
                        <p><span class="font-semibold">Email:</span> ${employee.email}</p>
                        <p><span class="font-semibold">Phone:</span> ${employee.phone || '-'}</p>
                        <p class="text-xs text-gray-500">Updated: ${updatedAt}</p>
                    </div>
                    <div class="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <button onclick="manager.showEmployeeDetails('${parsed.empId}')"
                                ${localEmployee ? '' : 'disabled'}
                                class="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 px-6 py-3 font-semibold text-white shadow-lg transition-all hover:-translate-y-1 hover:from-emerald-600 hover:to-green-700 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0">
                            ${localEmployee ? 'Edit Details' : 'Edit Needs Local Record'}
                        </button>
                        <button onclick="manager.downloadEmployeeQR('${parsed.empId}')"
                                ${localEmployee ? '' : 'disabled'}
                                class="w-full rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white shadow-lg transition-all hover:-translate-y-1 hover:bg-slate-800 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0">
                            ${localEmployee ? 'Download QR' : 'Download Needs Local Record'}
                        </button>
                    </div>
                </div>
            `;
            return;
        }

        resultDiv.innerHTML = `
            <div class="rounded-3xl border-4 border-red-200 bg-gradient-to-r from-red-50 to-rose-50 p-8 shadow-xl">
                <div class="text-center">
                    <h3 class="mb-2 text-2xl font-bold text-red-800">Employee Not Found</h3>
                    <p class="text-lg text-red-600">ID: ${parsed.empId}</p>
                </div>
            </div>
        `;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.manager = new EmployeeQRManager();
});
