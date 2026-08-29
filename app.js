(() => {
  "use strict";

  const NOTE_NAMES = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  const THAI_NAMES = {
    "C":"โด","C#":"โด#",
    "D":"เร","D#":"เร#",
    "E":"มี",
    "F":"ฟา","F#":"ฟา#",
    "G":"ซอล","G#":"ซอล#",
    "A":"ลา","A#":"ลา#",
    "B":"ที"
  };

  const THAI_TO_EN = {
    "โด":"C","โด#":"C#",
    "เร":"D","เร#":"D#",
    "มี":"E",
    "ฟา":"F","ฟา#":"F#",
    "ซอล":"G","ซอล#":"G#",
    "ลา":"A","ลา#":"A#",
    "ที":"B","ซี":"B"
  };

  const KEYBOARD_MAP = [
    ["KeyA",0,"A"],["KeyW",1,"W"],["KeyS",2,"S"],["KeyE",3,"E"],
    ["KeyD",4,"D"],["KeyF",5,"F"],["KeyT",6,"T"],["KeyG",7,"G"],
    ["KeyY",8,"Y"],["KeyH",9,"H"],["KeyU",10,"U"],["KeyJ",11,"J"],
    ["KeyK",12,"K"]
  ];

  const PIANO_START_OCTAVE = 2;
  const PIANO_END_OCTAVE = 6;

  let audioCtx = null;
  let masterGain = null;
  let compressor = null;

  let volume = 0.65;
  let waveform = "piano";
  let sustain = false;
  let keyboardOctave = 4;

  // ทำให้การแตะสั้น ๆ มีหางเสียงแบบเปียโนจริงมากขึ้น
  // MIN_TAP_RING = เวลาขั้นต่ำก่อนเริ่มปล่อยเสียง
  // NORMAL_RELEASE = ระยะเวลาที่เสียงค่อย ๆ เบาลง
  const MIN_TAP_RING = 0.48;
  const NORMAL_RELEASE = 0.68;

  const activeVoices = new Map();
  const sustainedVoices = new Map();
  const physicalPointers = new Map();
  const pressedCodes = new Set();

  let trainerNotes = [];
  let trainerIndex = 0;

  let isRecording = false;
  let recordingStart = 0;
  let recorded = [];
  let playbackTimers = [];

  let metronomeTimer = null;
  let metronomeBeat = 0;
  let bpm = 100;

  const $ = (id) => document.getElementById(id);

  const el = {
    piano: $("piano"),
    audioBtn: $("audioBtn"),
    labelMode: $("labelMode"),
    waveform: $("waveform"),
    volume: $("volume"),
    volumeValue: $("volumeValue"),
    keyboardOctaveText: $("keyboardOctaveText"),
    octaveDown: $("octaveDown"),
    octaveUp: $("octaveUp"),
    sustainBtn: $("sustainBtn"),
    lastNote: $("lastNote"),
    themeBtn: $("themeBtn"),

    trainerInput: $("trainerInput"),
    loadTrainer: $("loadTrainer"),
    resetTrainer: $("resetTrainer"),
    trainerStatus: $("trainerStatus"),
    trainerSequence: $("trainerSequence"),

    bpmMinus: $("bpmMinus"),
    bpmPlus: $("bpmPlus"),
    bpmValue: $("bpmValue"),
    bpmRange: $("bpmRange"),
    metronomeBtn: $("metronomeBtn"),
    beatDots: $("beatDots"),

    recordBtn: $("recordBtn"),
    playRecordBtn: $("playRecordBtn"),
    clearRecordBtn: $("clearRecordBtn"),
    recordInfo: $("recordInfo"),
    recordedNotes: $("recordedNotes")
  };

  function ensureAudio() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContext();

      masterGain = audioCtx.createGain();
      masterGain.gain.value = volume;

      compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.25;

      masterGain.connect(compressor);
      compressor.connect(audioCtx.destination);
    }

    if (audioCtx.state === "suspended") audioCtx.resume();
    el.audioBtn.textContent = "เสียงพร้อมใช้งาน";
  }

  function noteToMidi(note) {
    const match = note.match(/^([A-G])(#?)(-?\d+)$/);
    if (!match) return null;
    const [, letter, sharp, octaveText] = match;
    const pitch = letter + sharp;
    const octave = Number(octaveText);
    const index = NOTE_NAMES.indexOf(pitch);
    if (index < 0) return null;
    return (octave + 1) * 12 + index;
  }

  function midiToFrequency(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function splitNote(note) {
    const match = note.match(/^([A-G]#?)(-?\d+)$/);
    return match ? { pitch: match[1], octave: Number(match[2]) } : null;
  }

  function thaiLabel(note) {
    const parts = splitNote(note);
    if (!parts) return note;
    return `${THAI_NAMES[parts.pitch]}${parts.octave}`;
  }

  function displayLabel(note, mode = el.labelMode.value) {
    const parts = splitNote(note);
    if (!parts) return note;
    if (mode === "thai") return thaiLabel(note);
    if (mode === "english") return note;
    return `${thaiLabel(note)} (${note})`;
  }

  function makeVoice(note) {
    ensureAudio();

    const midi = noteToMidi(note);
    if (midi === null) return null;
    const frequency = midiToFrequency(midi);
    const now = audioCtx.currentTime;

    const voiceGain = audioCtx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.connect(masterGain);

    const oscillators = [];

    if (waveform === "piano") {
      const harmonics = [
        { type: "sine", ratio: 1, gain: 1.0 },
        { type: "sine", ratio: 2, gain: 0.22 },
        { type: "triangle", ratio: 3, gain: 0.08 }
      ];

      harmonics.forEach((h) => {
        const osc = audioCtx.createOscillator();
        const partialGain = audioCtx.createGain();
        osc.type = h.type;
        osc.frequency.value = frequency * h.ratio;
        partialGain.gain.value = h.gain;
        osc.connect(partialGain);
        partialGain.connect(voiceGain);
        osc.start(now);
        oscillators.push({ osc, partialGain });
      });

      voiceGain.gain.exponentialRampToValueAtTime(0.95, now + 0.012);
      voiceGain.gain.exponentialRampToValueAtTime(0.36, now + 0.55);
      voiceGain.gain.exponentialRampToValueAtTime(0.18, now + 2.4);
    } else {
      const osc = audioCtx.createOscillator();
      osc.type = waveform;
      osc.frequency.value = frequency;
      osc.connect(voiceGain);
      osc.start(now);
      oscillators.push({ osc });

      voiceGain.gain.exponentialRampToValueAtTime(0.75, now + 0.01);
      voiceGain.gain.exponentialRampToValueAtTime(0.42, now + 0.6);
    }

    return { note, voiceGain, oscillators, released: false, startedAt: now };
  }

  function releaseVoice(voice, quick = false) {
    if (!voice || voice.released || !audioCtx) return;
    voice.released = true;

    const now = audioCtx.currentTime;

    // quick ใช้เฉพาะตอน cleanup/panic เพื่อหยุดเสียงทันทีและกันเสียงค้าง
    if (quick) {
      const release = 0.09;
      voice.voiceGain.gain.cancelScheduledValues(now);
      voice.voiceGain.gain.setTargetAtTime(0.0001, now, release / 4);

      const stopAt = now + release + 0.12;
      voice.oscillators.forEach(({ osc }) => {
        try { osc.stop(stopAt); } catch (_) {}
      });
      return;
    }

    // ถ้าแตะแล้วปล่อยเร็ว จะยังปล่อยให้เสียงดังต่อจนถึง MIN_TAP_RING
    // ถ้ากดค้างเกินเวลานี้ จะเริ่ม release ทันทีเมื่อปล่อยปุ่ม
    const earliestReleaseAt = (voice.startedAt || now) + MIN_TAP_RING;
    const releaseAt = Math.max(now, earliestReleaseAt);

    voice.voiceGain.gain.cancelScheduledValues(releaseAt);
    voice.voiceGain.gain.setTargetAtTime(0.0001, releaseAt, NORMAL_RELEASE / 4);

    const stopAt = releaseAt + NORMAL_RELEASE + 0.16;
    voice.oscillators.forEach(({ osc }) => {
      try { osc.stop(stopAt); } catch (_) {}
    });
  }

  function setKeyActive(note, active) {
    document.querySelectorAll(`[data-note="${CSS.escape(note)}"]`)
      .forEach(key => key.classList.toggle("active", active));
  }

  function playNote(note, source = "pointer") {
    ensureAudio();

    // ถ้า Sustain กำลังค้างเสียงของโน้ตเดิมอยู่ ให้หยุดเสียงเก่าก่อน
    // ไม่เช่นนั้นการกดโน้ตเดิมซ้ำจะเขียนทับ Map และทิ้ง oscillator เก่าไว้เบื้องหลัง
    const oldSustainedVoice = sustainedVoices.get(note);
    if (oldSustainedVoice) {
      releaseVoice(oldSustainedVoice, true);
      sustainedVoices.delete(note);
    }

    if (!activeVoices.has(note)) {
      const voice = makeVoice(note);
      if (voice) activeVoices.set(note, voice);
    }

    setKeyActive(note, true);
    el.lastNote.textContent = displayLabel(note);

    if (isRecording && source !== "playback") {
      recorded.push({
        type: "on",
        note,
        time: performance.now() - recordingStart
      });
      updateRecorderUI();
    }

    checkTrainer(note);
  }

  function stopNote(note, source = "pointer") {
    const voice = activeVoices.get(note);
    if (!voice) {
      setKeyActive(note, false);
      return;
    }

    activeVoices.delete(note);

    if (sustain) {
      sustainedVoices.set(note, voice);
    } else {
      releaseVoice(voice);
      setKeyActive(note, false);
    }

    if (isRecording && source !== "playback") {
      recorded.push({
        type: "off",
        note,
        time: performance.now() - recordingStart
      });
      updateRecorderUI();
    }
  }

  function releaseSustained(quick = false) {
    sustainedVoices.forEach((voice, note) => {
      releaseVoice(voice, quick);
      setKeyActive(note, false);
    });
    sustainedVoices.clear();
  }

  function stopAllNotes({ quick = true, resetSustain = true } = {}) {
    // ใช้เป็น panic/cleanup เมื่อ browser เสีย focus, เปลี่ยน tab, จอดับ ฯลฯ
    activeVoices.forEach((voice, note) => {
      releaseVoice(voice, quick);
      setKeyActive(note, false);
    });
    activeVoices.clear();

    releaseSustained(quick);
    physicalPointers.clear();
    pressedCodes.clear();

    if (resetSustain) {
      sustain = false;
      el.sustainBtn.classList.remove("active");
      el.sustainBtn.setAttribute("aria-pressed", "false");
      el.sustainBtn.textContent = "ปิด";
    }
  }

  function setSustain(next) {
    sustain = next;
    el.sustainBtn.classList.toggle("active", sustain);
    el.sustainBtn.setAttribute("aria-pressed", String(sustain));
    el.sustainBtn.textContent = sustain ? "เปิด" : "ปิด";
    if (!sustain) releaseSustained();
  }

  function createPiano() {
    el.piano.innerHTML = "";

    const whiteIndexByNote = new Map();
    let whiteCounter = 0;

    for (let octave = PIANO_START_OCTAVE; octave <= PIANO_END_OCTAVE; octave++) {
      NOTE_NAMES.forEach((pitch) => {
        const note = `${pitch}${octave}`;
        const isBlack = pitch.includes("#");

        if (!isBlack) {
          const key = document.createElement("div");
          key.className = "key white-key";
          key.dataset.note = note;
          key.setAttribute("role", "button");
          key.setAttribute("aria-label", displayLabel(note));

          const label = document.createElement("div");
          label.className = "key-label";
          key.appendChild(label);

          el.piano.appendChild(key);
          whiteIndexByNote.set(note, whiteCounter);
          whiteCounter++;
        }
      });
    }

    const whiteWidth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--white-key-width")) || 72;
    const blackWidth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--black-key-width")) || 46;

    for (let octave = PIANO_START_OCTAVE; octave <= PIANO_END_OCTAVE; octave++) {
      NOTE_NAMES.forEach((pitch) => {
        if (!pitch.includes("#")) return;

        const note = `${pitch}${octave}`;
        const basePitch = pitch[0];
        const baseNote = `${basePitch}${octave}`;
        const leftWhiteIndex = whiteIndexByNote.get(baseNote);
        if (leftWhiteIndex === undefined) return;

        const key = document.createElement("div");
        key.className = "key black-key";
        key.dataset.note = note;
        key.setAttribute("role", "button");
        key.setAttribute("aria-label", displayLabel(note));
        key.style.left = `${(leftWhiteIndex + 1) * whiteWidth - blackWidth / 2}px`;

        const label = document.createElement("div");
        label.className = "key-label";
        key.appendChild(label);

        el.piano.appendChild(key);
      });
    }

    bindPointerEvents();
    updateKeyLabels();
    updateKeyboardKeyHints();
  }

  function bindPointerEvents() {
    el.piano.querySelectorAll(".key").forEach((key) => {
      key.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        key.setPointerCapture?.(e.pointerId);
        const note = key.dataset.note;
        physicalPointers.set(e.pointerId, note);
        playNote(note, "pointer");
      });

      key.addEventListener("pointerup", (e) => {
        const note = physicalPointers.get(e.pointerId) || key.dataset.note;
        physicalPointers.delete(e.pointerId);
        stopNote(note, "pointer");
      });

      key.addEventListener("pointercancel", (e) => {
        const note = physicalPointers.get(e.pointerId) || key.dataset.note;
        physicalPointers.delete(e.pointerId);
        stopNote(note, "pointer");
      });

      key.addEventListener("contextmenu", (e) => e.preventDefault());
    });
  }

  function updateKeyLabels() {
    el.piano.querySelectorAll(".key").forEach((key) => {
      const note = key.dataset.note;
      const parts = splitNote(note);
      const label = key.querySelector(".key-label");
      if (!parts || !label) return;

      const mode = el.labelMode.value;
      let strong = "";
      let small = "";

      if (mode === "thai") {
        strong = THAI_NAMES[parts.pitch];
        small = `อ็อกเทฟ ${parts.octave}`;
      } else if (mode === "english") {
        strong = parts.pitch;
        small = `Octave ${parts.octave}`;
      } else {
        strong = THAI_NAMES[parts.pitch];
        small = note;
      }

      label.innerHTML = `<strong>${strong}</strong><small>${small}</small>`;
      key.setAttribute("aria-label", displayLabel(note));
    });

    renderTrainer();
    updateRecordedNotesView();
  }

  function noteFromKeyboardCode(code) {
    const item = KEYBOARD_MAP.find(([keyCode]) => keyCode === code);
    if (!item) return null;

    const offset = item[1];
    const midi = (keyboardOctave + 1) * 12 + offset;
    const pitch = NOTE_NAMES[midi % 12];
    const octave = Math.floor(midi / 12) - 1;
    return `${pitch}${octave}`;
  }

  function updateKeyboardKeyHints() {
    el.piano.querySelectorAll(".key-kbd").forEach(n => n.remove());

    KEYBOARD_MAP.forEach(([code, offset, label]) => {
      const note = noteFromKeyboardCode(code);
      const key = el.piano.querySelector(`[data-note="${CSS.escape(note)}"]`);
      if (!key) return;

      const hint = document.createElement("span");
      hint.className = "key-kbd";
      hint.textContent = label;
      key.appendChild(hint);
    });

    el.keyboardOctaveText.textContent = `C${keyboardOctave}`;
  }

  function normalizeTrainerToken(raw) {
    let token = raw.trim().replace(/[,，]/g, "");
    if (!token) return null;

    token = token
      .replace(/♯/g, "#")
      .replace(/＃/g, "#")
      .replace(/♭/g, "b");

    const thaiMatch = token.match(/^(โด|เร|มี|ฟา|ซอล|ลา|ที|ซี)(#?)(-?\d+)?$/);
    if (thaiMatch) {
      const [, base, sharp, octaveText] = thaiMatch;
      const pitch = THAI_TO_EN[base + sharp];
      if (!pitch) return null;
      const octave = octaveText !== undefined ? Number(octaveText) : 4;
      return `${pitch}${octave}`;
    }

    token = token.toUpperCase();
    const enMatch = token.match(/^([A-G])(#?)(-?\d+)?$/);
    if (enMatch) {
      const [, letter, sharp, octaveText] = enMatch;
      const octave = octaveText !== undefined ? Number(octaveText) : 4;
      return `${letter}${sharp}${octave}`;
    }

    return null;
  }

  function parseTrainerInput(text) {
    return text
      .split(/\s+/)
      .map(normalizeTrainerToken)
      .filter(Boolean)
      .filter(note => {
        const parts = splitNote(note);
        return parts && parts.octave >= PIANO_START_OCTAVE && parts.octave <= PIANO_END_OCTAVE;
      });
  }

  function renderTrainer() {
    el.trainerSequence.innerHTML = "";
    trainerNotes.forEach((note, i) => {
      const chip = document.createElement("span");
      chip.className = "note-chip";
      if (i < trainerIndex) chip.classList.add("done");
      if (i === trainerIndex) chip.classList.add("current");
      chip.textContent = displayLabel(note);
      el.trainerSequence.appendChild(chip);
    });

    el.piano.querySelectorAll(".key.expected").forEach(k => k.classList.remove("expected"));

    if (trainerNotes.length && trainerIndex < trainerNotes.length) {
      const target = trainerNotes[trainerIndex];
      const key = el.piano.querySelector(`[data-note="${CSS.escape(target)}"]`);
      key?.classList.add("expected");
      el.trainerStatus.textContent = `ตัวถัดไป: ${displayLabel(target)} • ${trainerIndex + 1}/${trainerNotes.length}`;
    } else if (trainerNotes.length && trainerIndex >= trainerNotes.length) {
      el.trainerStatus.textContent = `ครบแล้ว ${trainerNotes.length} โน้ต`;
    } else {
      el.trainerStatus.textContent = "ยังไม่ได้โหลดเพลง";
    }
  }

  function checkTrainer(note) {
    if (!trainerNotes.length || trainerIndex >= trainerNotes.length) return;

    const expected = trainerNotes[trainerIndex];
    if (note === expected) {
      trainerIndex++;
      renderTrainer();
    } else {
      const currentChip = el.trainerSequence.children[trainerIndex];
      currentChip?.classList.add("wrong");
      setTimeout(() => currentChip?.classList.remove("wrong"), 400);
    }
  }

  function setBpm(next) {
    bpm = Math.max(40, Math.min(240, Number(next)));
    el.bpmRange.value = String(bpm);
    el.bpmValue.textContent = String(bpm);

    if (metronomeTimer) {
      stopMetronome();
      startMetronome();
    }
  }

  function metronomeClick(accent = false) {
    ensureAudio();

    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = "square";
    osc.frequency.value = accent ? 1200 : 850;
    gain.gain.setValueAtTime(accent ? 0.18 : 0.10, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  function tickMetronome() {
    const dots = [...el.beatDots.children];
    dots.forEach(d => d.classList.remove("on"));
    dots[metronomeBeat]?.classList.add("on");
    metronomeClick(metronomeBeat === 0);
    metronomeBeat = (metronomeBeat + 1) % 4;
  }

  function startMetronome() {
    ensureAudio();
    tickMetronome();
    metronomeTimer = setInterval(tickMetronome, 60000 / bpm);
    el.metronomeBtn.textContent = "หยุด Metronome";
  }

  function stopMetronome() {
    clearInterval(metronomeTimer);
    metronomeTimer = null;
    metronomeBeat = 0;
    [...el.beatDots.children].forEach(d => d.classList.remove("on"));
    el.metronomeBtn.textContent = "เริ่ม Metronome";
  }

  function updateRecorderUI() {
    const noteOns = recorded.filter(e => e.type === "on");
    el.playRecordBtn.disabled = noteOns.length === 0 || isRecording;
    el.clearRecordBtn.disabled = recorded.length === 0 || isRecording;

    if (isRecording) {
      el.recordInfo.textContent = `กำลังบันทึก • ${noteOns.length} โน้ต`;
    } else if (recorded.length) {
      const duration = Math.max(...recorded.map(e => e.time), 0);
      el.recordInfo.textContent = `${noteOns.length} โน้ต • ${(duration / 1000).toFixed(1)} วินาที`;
    } else {
      el.recordInfo.textContent = "ยังไม่มีการบันทึก";
    }

    updateRecordedNotesView();
  }

  function updateRecordedNotesView() {
    el.recordedNotes.innerHTML = "";
    recorded
      .filter(e => e.type === "on")
      .forEach((event) => {
        const span = document.createElement("span");
        span.textContent = displayLabel(event.note);
        el.recordedNotes.appendChild(span);
      });
  }

  function startRecording() {
    stopPlayback();
    recorded = [];
    isRecording = true;
    recordingStart = performance.now();
    el.recordBtn.classList.add("recording");
    el.recordBtn.textContent = "■ หยุดบันทึก";
    updateRecorderUI();
  }

  function stopRecording() {
    isRecording = false;
    el.recordBtn.classList.remove("recording");
    el.recordBtn.textContent = "● เริ่มบันทึก";
    updateRecorderUI();
  }

  function stopPlayback() {
    playbackTimers.forEach(clearTimeout);
    playbackTimers = [];
  }

  function playRecording() {
    if (!recorded.length) return;
    ensureAudio();
    stopPlayback();

    const duration = Math.max(...recorded.map(e => e.time), 0);

    recorded.forEach((event) => {
      const timer = setTimeout(() => {
        if (event.type === "on") playNote(event.note, "playback");
        else stopNote(event.note, "playback");
      }, event.time);
      playbackTimers.push(timer);
    });

    const endTimer = setTimeout(() => {
      [...activeVoices.keys()].forEach(note => stopNote(note, "playback"));
      releaseSustained();
    }, duration + 700);
    playbackTimers.push(endTimer);
  }

  function scrollToKeyboardArea() {
    const note = `C${keyboardOctave}`;
    const key = el.piano.querySelector(`[data-note="${note}"]`);
    key?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }

  // ---------- Events ----------

  el.audioBtn.addEventListener("click", ensureAudio);

  el.volume.addEventListener("input", () => {
    volume = Number(el.volume.value) / 100;
    el.volumeValue.textContent = `${el.volume.value}%`;
    if (masterGain && audioCtx) {
      masterGain.gain.setTargetAtTime(volume, audioCtx.currentTime, 0.01);
    }
  });

  el.waveform.addEventListener("change", () => {
    waveform = el.waveform.value;
  });

  el.labelMode.addEventListener("change", updateKeyLabels);

  el.octaveDown.addEventListener("click", () => {
    keyboardOctave = Math.max(PIANO_START_OCTAVE, keyboardOctave - 1);
    updateKeyboardKeyHints();
    scrollToKeyboardArea();
  });

  el.octaveUp.addEventListener("click", () => {
    keyboardOctave = Math.min(PIANO_END_OCTAVE - 1, keyboardOctave + 1);
    updateKeyboardKeyHints();
    scrollToKeyboardArea();
  });

  el.sustainBtn.addEventListener("click", () => setSustain(!sustain));

  el.themeBtn.addEventListener("click", () => {
    document.body.classList.toggle("dark");
    localStorage.setItem("thaiPianoTheme", document.body.classList.contains("dark") ? "dark" : "light");
  });

  el.loadTrainer.addEventListener("click", () => {
    trainerNotes = parseTrainerInput(el.trainerInput.value);
    trainerIndex = 0;

    if (!trainerNotes.length) {
      el.trainerStatus.textContent = "ไม่พบโน้ตที่รองรับ ลองใช้ เช่น โด4 เร4 มี4 หรือ C4 D4 E4";
    }

    renderTrainer();
  });

  el.resetTrainer.addEventListener("click", () => {
    trainerIndex = 0;
    renderTrainer();
  });

  el.bpmMinus.addEventListener("click", () => setBpm(bpm - 5));
  el.bpmPlus.addEventListener("click", () => setBpm(bpm + 5));
  el.bpmRange.addEventListener("input", () => setBpm(el.bpmRange.value));

  el.metronomeBtn.addEventListener("click", () => {
    if (metronomeTimer) stopMetronome();
    else startMetronome();
  });

  el.recordBtn.addEventListener("click", () => {
    if (isRecording) stopRecording();
    else startRecording();
  });

  el.playRecordBtn.addEventListener("click", playRecording);

  el.clearRecordBtn.addEventListener("click", () => {
    stopPlayback();
    recorded = [];
    updateRecorderUI();
  });

  window.addEventListener("keydown", (e) => {
    if (["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName)) return;

    if (e.code === "Space") {
      e.preventDefault();
      if (!e.repeat) setSustain(true);
      return;
    }

    const note = noteFromKeyboardCode(e.code);
    if (!note || e.repeat || pressedCodes.has(e.code)) return;

    pressedCodes.add(e.code);
    playNote(note, "keyboard");
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      setSustain(false);
      return;
    }

    const note = noteFromKeyboardCode(e.code);
    pressedCodes.delete(e.code);
    if (note) stopNote(note, "keyboard");
  });

  // กัน Sustain/โน้ตค้างเมื่อ keyup หรือ pointerup หายไประหว่างสลับแอป/ล็อกจอ
  window.addEventListener("blur", () => {
    stopAllNotes({ quick: true, resetSustain: true });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopAllNotes({ quick: true, resetSustain: true });
    }
  });

  window.addEventListener("pagehide", () => {
    stopAllNotes({ quick: true, resetSustain: true });
  });

  // กัน double-tap zoom ขณะกดคีย์รัว ๆ บนมือถือ โดยยังคงลาก piano แนวนอนได้
  let lastPianoTouchEnd = 0;
  el.piano.addEventListener("touchend", (e) => {
    const now = Date.now();
    if (now - lastPianoTouchEnd <= 320) {
      e.preventDefault();
    }
    lastPianoTouchEnd = now;
  }, { passive: false });

  // Safari/iOS บางเวอร์ชันยังยิง gesture event สำหรับ pinch zoom
  ["gesturestart", "gesturechange", "gestureend"].forEach((eventName) => {
    el.piano.addEventListener(eventName, (e) => e.preventDefault(), { passive: false });
  });

  window.addEventListener("resize", () => {
    // Rebuild to keep black keys aligned if CSS responsive sizes change.
    createPiano();
  });

  // ---------- Init ----------

  const savedTheme = localStorage.getItem("thaiPianoTheme");
  if (savedTheme === "dark") document.body.classList.add("dark");

  createPiano();
  setBpm(100);
  updateRecorderUI();

  // Initial scroll near C4 after layout.
  setTimeout(scrollToKeyboardArea, 200);
})();
