const { ipcRenderer } = require('electron');

// State
const WORK = 'work';
const SHORT_BREAK = 'short_break';
const LONG_BREAK = 'long_break';

const state = {
  mode: WORK,
  running: false,
  timeLeft: 25 * 60,
  totalTime: 25 * 60,
  completedSessions: 0,
  interval: null,
  pinned: true,
};

// DOM elements
const elTime = document.getElementById('time');
const elLabel = document.getElementById('session-label');
const elBtnStart = document.getElementById('btn-start');
const elBtnReset = document.getElementById('btn-reset');
const elBtnPin = document.getElementById('btn-pin');
const elProgress = document.getElementById('progress-circle');
const elDots = document.querySelectorAll('#session-dots .dot');
const elWorkDuration = document.getElementById('work-duration');
const elShortBreak = document.getElementById('short-break');
const elLongBreak = document.getElementById('long-break');

const PROGRESS_CIRCUMFERENCE = 2 * Math.PI * 88; // ~552.92

elProgress.style.strokeDasharray = PROGRESS_CIRCUMFERENCE;
elProgress.style.strokeDashoffset = '0';

// ----- Helpers -----
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function updateDisplay() {
  elTime.textContent = formatTime(state.timeLeft);
  const fraction = state.timeLeft / state.totalTime;
  elProgress.style.strokeDashoffset = PROGRESS_CIRCUMFERENCE * (1 - fraction);
}

function getDuration(mode) {
  if (mode === WORK) return parseInt(elWorkDuration.value, 10) * 60;
  if (mode === SHORT_BREAK) return parseInt(elShortBreak.value, 10) * 60;
  return parseInt(elLongBreak.value, 10) * 60;
}

function updateLabel() {
  const labels = { work: '工作时间', short_break: '短休息', long_break: '长休息' };
  elLabel.textContent = labels[state.mode];
  elProgress.classList.toggle('break', state.mode !== WORK);
}

function syncFromSettings() {
  if (!state.running) {
    state.totalTime = getDuration(state.mode);
    state.timeLeft = state.totalTime;
  }
  updateDisplay();
}

elWorkDuration.addEventListener('input', syncFromSettings);
elShortBreak.addEventListener('input', syncFromSettings);
elLongBreak.addEventListener('input', syncFromSettings);

// ----- Session dots -----
function updateDots() {
  elDots.forEach((dot, i) => {
    const wasFilled = dot.classList.contains('filled');
    const isFilled = i < state.completedSessions;
    if (wasFilled !== isFilled) {
      dot.classList.toggle('filled', isFilled);
    }
  });
}

// ----- Timer -----
function startTimer() {
  state.running = true;
  state.interval = setInterval(() => {
    state.timeLeft--;
    updateDisplay();

    if (state.timeLeft <= 0) {
      clearInterval(state.interval);
      state.interval = null;
      onSessionEnd();
    }
  }, 1000);

  elBtnStart.textContent = '暂停';
  elBtnStart.classList.add('running');
}

function pauseTimer() {
  state.running = false;
  clearInterval(state.interval);
  state.interval = null;
  elBtnStart.textContent = '开始';
  elBtnStart.classList.remove('running');
}

function resetTimer() {
  if (state.running) pauseTimer();
  state.totalTime = getDuration(state.mode);
  state.timeLeft = state.totalTime;
  updateDisplay();
}

function switchMode(mode) {
  state.mode = mode;
  state.running = false;
  clearInterval(state.interval);
  state.interval = null;
  state.totalTime = getDuration(mode);
  state.timeLeft = state.totalTime;
  updateDisplay();
  updateLabel();
  updateDots();

  elBtnStart.textContent = '开始';
  elBtnStart.classList.remove('running');
}

function playAlarm() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  for (let i = 0; i < 3; i++) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.3, ctx.currentTime + i * 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.3 + 0.25);
    osc.start(ctx.currentTime + i * 0.3);
    osc.stop(ctx.currentTime + i * 0.3 + 0.25);
  }
}

function onSessionEnd() {
  state.running = false;
  elBtnStart.textContent = '开始';
  elBtnStart.classList.remove('running');
  playAlarm();

  if (state.mode === WORK) {
    state.completedSessions++;
    if (state.completedSessions >= 4) {
      state.completedSessions = 0;
      switchMode(LONG_BREAK);
      notify('🍅 番茄完成！', '4个工作周期已完成，开始长休息吧~');
    } else {
      switchMode(SHORT_BREAK);
      notify('🍅 工作完成！', '休息一下吧~');
    }
  } else {
    switchMode(WORK);
    notify('休息结束！', '开始新的番茄吧~');
  }
}

function notify(title, body) {
  ipcRenderer.send('show-notification', { title, body });
}

// ----- Button handlers -----
elBtnStart.addEventListener('click', () => {
  if (state.running) {
    pauseTimer();
  } else {
    // Sync from settings on start in case they changed
    state.totalTime = getDuration(state.mode);
    if (state.timeLeft > state.totalTime) state.timeLeft = state.totalTime;
    startTimer();
  }
});

elBtnReset.addEventListener('click', resetTimer);

// ----- Window controls -----
elBtnPin.addEventListener('click', () => {
  state.pinned = !state.pinned;
  elBtnPin.classList.toggle('pinned', state.pinned);
  ipcRenderer.send('toggle-always-on-top', state.pinned);
});
elBtnPin.classList.add('pinned');

document.getElementById('btn-min').addEventListener('click', () => {
  ipcRenderer.send('minimize-window');
});

document.getElementById('btn-close').addEventListener('click', () => {
  ipcRenderer.send('close-window');
});

// ----- Init -----
updateDisplay();
updateLabel();
updateDots();
