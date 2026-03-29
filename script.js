// script.js
let html5QrcodeScanner;
let html5QrCode;
let scanHistory = [];
const HISTORY_LIMIT = 5;

// DOM Elements
const btnStart = document.getElementById('btn-start');
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('main.main-content');
const generateText = document.getElementById('generate-text');
const qrcodeOutput = document.getElementById('qrcode-output');
const btnDownloadQr = document.getElementById('btn-download-qr');
const genPlaceholder = document.getElementById('gen-placeholder');
let qrCodeGenerator = null;
const btnStop = document.getElementById('btn-stop');
const readerPlaceholder = document.getElementById('reader-placeholder');
const statusIndicator = document.getElementById('scan-status');
const resultText = document.getElementById('result-text');
const resultBox = document.querySelector('.result-box');
const btnCopy = document.getElementById('btn-copy');
const btnOpen = document.getElementById('btn-open');
const historyList = document.getElementById('history-list');
const themeToggle = document.getElementById('theme-toggle');
const themeIcon = document.getElementById('theme-icon');

// Initialization
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    loadHistory();
    initTabs();
    qrcodeOutput.classList.add('empty');
});

// Tab Management
function initTabs() {
    tabBtns.forEach(btn => {
        btn.addEventListener('click', async () => {
            // Stop scanning if switching away
            if (btn.dataset.tab === 'generate-tab' && html5QrCode && html5QrCode.isScanning) {
                await stopScanner();
            }

            // Update active button
            tabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // Update active content
            tabContents.forEach(content => {
                if (content.id === btn.dataset.tab) {
                    content.classList.remove('hidden-tab');
                } else {
                    content.classList.add('hidden-tab');
                }
            });
        });
    });
}

// QR Generator Logic
function generateQR() {
    const text = generateText.value.trim();
    if (!text) {
        showToast('Please enter some text or URL to encode', 'error');
        generateText.focus();
        return;
    }

    // Clear previous
    qrcodeOutput.innerHTML = '';
    qrcodeOutput.classList.remove('empty');
    
    // Generate new
    try {
        qrCodeGenerator = new QRCode(qrcodeOutput, {
            text: text,
            width: 256,
            height: 256,
            colorDark: "#000000",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.H
        });
        
        btnDownloadQr.disabled = false;
        showToast('QR Code generated successfully!', 'success');
    } catch (err) {
        console.error(err);
        showToast('Failed to generate QR code', 'error');
    }
}

function clearGenerator() {
    generateText.value = '';
    qrcodeOutput.innerHTML = '<p class="placeholder-text" id="gen-placeholder">Generated QR code will appear here</p>';
    qrcodeOutput.classList.add('empty');
    btnDownloadQr.disabled = true;
    qrCodeGenerator = null;
}

function downloadQR() {
    if (!qrCodeGenerator) return;
    
    const canvas = qrcodeOutput.querySelector('canvas');
    const img = qrcodeOutput.querySelector('img'); // Sometimes qrcode.js outputs img instead of canvas depending on browser
    let src = '';
    
    if (canvas) {
        src = canvas.toDataURL("image/png");
    } else if (img) {
        src = img.src;
    }
    
    if (src) {
        const link = document.createElement('a');
        link.href = src;
        link.download = 'qrcode.png';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast('Download started', 'success');
    } else {
        showToast('Could not find image to download', 'error');
    }
}

// Theme Management
function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeIcon(savedTheme);

    themeToggle.addEventListener('click', () => {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
        updateThemeIcon(newTheme);
    });
}

function updateThemeIcon(theme) {
    if (theme === 'dark') {
        themeIcon.className = 'fa-solid fa-moon';
    } else {
        themeIcon.className = 'fa-solid fa-sun';
    }
}

// Scanner Logic
function initScannerIfNeeded() {
    if (!html5QrCode) {
        html5QrCode = new Html5Qrcode("reader");
    }
}

async function startScanner() {
    try {
        initScannerIfNeeded();
        
        btnStart.classList.add('hidden');
        btnStop.classList.remove('hidden');
        readerPlaceholder.style.display = 'none';
        
        updateStatus('Requesting camera permissions...', 'scanning');

        const config = { fps: 10, qrbox: { width: 250, height: 250 }, aspectRatio: 1.333334 };
        
        try {
            await html5QrCode.start(
                { facingMode: "environment" }, 
                config, 
                onScanSuccess, 
                onScanFailure
            );
        } catch (facingErr) {
            console.warn("facingMode check failed, falling back to basic camera selection.", facingErr);
            // Fallback: get discrete cameras and pick one (usually the back camera is the last one in the list on some devices, or just use the first available)
            const cameras = await Html5Qrcode.getCameras();
            if (cameras && cameras.length > 0) {
                let cameraId = cameras[cameras.length - 1].id;
                await html5QrCode.start(
                    cameraId, 
                    config, 
                    onScanSuccess, 
                    onScanFailure
                );
            } else {
                throw facingErr; // no cameras reported
            }
        }
        
        updateStatus('Camera active. Point at a QR code.', 'scanning');
    } catch (err) {
        console.error("Error starting camera:", err);
        
        // If they are on mobile over local network HTTP, browser security blocks the camera.
        if (window.isSecureContext === false) {
             showToast('Browser blocked camera. Use HTTPS or localhost.', 'error');
             updateStatus('Camera requires secure connection (HTTPS).', 'error');
        } else {
             showToast('Failed to access camera: ' + (err.message || err), 'error');
             updateStatus('Camera access failed.', 'error');
        }
        stopScanner();
    }
}

async function stopScanner() {
    if (html5QrCode && html5QrCode.isScanning) {
        try {
            await html5QrCode.stop();
        } catch (err) {
            console.error("Error stopping scanner.", err);
        }
    }
    
    btnStart.classList.remove('hidden');
    btnStop.classList.add('hidden');
    readerPlaceholder.style.display = 'flex';
    updateStatus('Ready to scan.', '');
}

async function handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    try {
        initScannerIfNeeded();
        
        // If camera is running, stop it first
        if (html5QrCode.isScanning) {
            await stopScanner();
        }

        updateStatus('Scanning image...', 'scanning');
        
        const result = await html5QrCode.scanFile(file, true);
        onScanSuccess(result);
        
        // Reset file input
        event.target.value = '';
    } catch (err) {
        console.error("Error scanning file:", err);
        showToast('No QR code found in the image.', 'error');
        updateStatus('No QR code detected in image.', 'error');
        // Reset file input
        event.target.value = '';
    }
}

function onScanSuccess(decodedText, decodedResult) {
    // Prevent duplicated rapid scans of same code
    if (scanHistory.length > 0 && scanHistory[0].text === decodedText && (Date.now() - scanHistory[0].timestamp < 3000)) {
        return; 
    }

    // Play beep sound (optional, HTML5 Web Audio could be used here)
    showToast('QR Code captured!', 'success');
    updateStatus('Scan successful!', 'success');
    
    displayResult(decodedText);
    addToHistory(decodedText);
}

function onScanFailure(error) {
    // Continuous errors are expected when nothing is in frame, just ignore
}

// Result Handling
function displayResult(text) {
    // Check if URL
    const isUrl = isValidUrl(text);
    
    resultText.innerHTML = '';
    resultText.classList.remove('placeholder-text');
    
    if (isUrl) {
        const link = document.createElement('a');
        link.href = text;
        link.target = '_blank';
        link.textContent = text;
        link.style.color = 'var(--accent-color)';
        link.style.wordBreak = 'break-all';
        resultText.appendChild(link);
        
        btnOpen.disabled = false;
        btnOpen.dataset.url = text;
    } else {
        resultText.textContent = text;
        btnOpen.disabled = true;
    }
    
    resultBox.classList.add('has-result');
    btnCopy.disabled = false;
    btnCopy.dataset.text = text;
}

// Utility Functions
function isValidUrl(string) {
    try {
        new URL(string);
        return true;
    } catch (_) {
        return false;
    }
}

function updateStatus(message, stateClass) {
    statusIndicator.textContent = message;
    statusIndicator.className = 'status-indicator ' + stateClass;
}

function copyResult() {
    const text = btnCopy.dataset.text;
    if (!text) return;

    navigator.clipboard.writeText(text).then(() => {
        showToast('Copied to clipboard!', 'success');
        
        const icon = btnCopy.querySelector('i');
        icon.className = 'fa-solid fa-check';
        setTimeout(() => {
            icon.className = 'fa-regular fa-copy';
        }, 2000);
    }).catch(err => {
        console.error('Failed to copy text: ', err);
        showToast('Failed to copy', 'error');
    });
}

function openLink() {
    const url = btnOpen.dataset.url;
    if (url) {
        window.open(url, '_blank');
    }
}

// History Management
function loadHistory() {
    const saved = sessionStorage.getItem('qrHistory');
    if (saved) {
        scanHistory = JSON.parse(saved);
        renderHistory();
    }
}

function addToHistory(text) {
    const entry = {
        text: text,
        timestamp: Date.now(),
        isUrl: isValidUrl(text)
    };
    
    // Add to beginning
    scanHistory.unshift(entry);
    
    // Keep max n items
    if (scanHistory.length > HISTORY_LIMIT) {
        scanHistory.pop();
    }
    
    sessionStorage.setItem('qrHistory', JSON.stringify(scanHistory));
    renderHistory();
}

function renderHistory() {
    if (scanHistory.length === 0) {
        historyList.innerHTML = '<li class="empty-history">No scan history for this session.</li>';
        return;
    }
    
    historyList.innerHTML = '';
    
    scanHistory.forEach((item, index) => {
        const li = document.createElement('li');
        li.className = 'history-item';
        
        const contentDiv = document.createElement('div');
        contentDiv.className = 'history-content';
        
        // Truncate text for display if too long
        let displayText = item.text;
        if (displayText.length > 40) {
            displayText = displayText.substring(0, 37) + '...';
        }
        
        contentDiv.textContent = displayText;
        contentDiv.title = item.text; // show full text on hover
        
        // Add click listener to re-display
        li.style.cursor = 'pointer';
        li.addEventListener('click', () => {
            displayResult(item.text);
            showToast('Loaded from history', 'success');
        });
        
        const timeDiv = document.createElement('div');
        timeDiv.className = 'history-time';
        const date = new Date(item.timestamp);
        timeDiv.textContent = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`;
        
        li.appendChild(contentDiv);
        li.appendChild(timeDiv);
        
        historyList.appendChild(li);
    });
}

// Toast Notifications
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icon = type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-circle-exclamation' : 'fa-info-circle');
    
    toast.innerHTML = `
        <i class="fa-solid ${icon}"></i>
        <span>${message}</span>
    `;
    
    container.appendChild(toast);
    
    // Auto remove after 3 seconds
    setTimeout(() => {
        toast.classList.add('hiding');
        setTimeout(() => {
            container.removeChild(toast);
        }, 300); // Wait for transition to finish
    }, 3000);
}
