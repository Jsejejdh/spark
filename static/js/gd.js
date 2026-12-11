(() => {
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const words = (t) => (t.match(/[\w'-]+/g) || []).length;

  const PHASE_LABELS = {
    opening: 'OPENING STATEMENTS',
    discussion: 'OPEN DISCUSSION',
    conclusion: 'CONCLUSION',
    done: 'FINISHED',
  };
  const STUDENT_COLOR = '#68d8e8';

  const state = {
    sessionId: null, mode: 'join', studentName: 'You',
    agents: {}, turns: [], total: 0, paused: false, running: false,
    status: {},
  };

  // ---------------------------------------------------------------- helpers
  async function api(path, body) {
    const res = await fetch(`/gd/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({ ok: false, message: 'Unexpected server response.' }));
    if (!res.ok || !data.ok) throw new Error(data.message || `Request failed (${res.status})`);
    return data;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function showError(node, message) {
    node.textContent = message;
    node.hidden = !message;
  }

  // ---------------------------------------------------------------- setup
  let selectedMode = 'join';
  document.querySelectorAll('.gd-modes .mode-card').forEach((card) => {
    card.addEventListener('click', () => {
      selectedMode = card.dataset.mode;
      document.querySelectorAll('.gd-modes .mode-card').forEach((c) => {
        c.classList.toggle('active', c === card);
        c.setAttribute('aria-pressed', String(c === card));
      });
      $('nameWrap').hidden = selectedMode !== 'join';
      [...$('length').options].forEach((o) => { o.textContent = o.dataset[selectedMode]; });
    });
  });

  $('topicSelect').addEventListener('change', () => {
    const custom = $('topicSelect').value === '__custom';
    $('customTopic').hidden = !custom;
    if (custom) $('customTopic').focus();
    showError($('topicError'), '');
  });
  $('customTopic').addEventListener('input', () => showError($('topicError'), ''));
  $('studentName').addEventListener('input', () => showError($('nameError'), ''));

  function renderPersonalities() {
    const root = $('personalities');
    const previous = [...root.querySelectorAll('textarea')].map(x => x.value);
    root.replaceChildren();
    for (let i = 0; i < Number($('participantCount').value); i++) {
      const label = el('label', '', `Participant ${i+1} personality (optional)`);
      const field = document.createElement('textarea');
      field.maxLength = 400; field.rows = 2; field.id = `personality${i}`;
      label.htmlFor = field.id; field.value = previous[i] || '';
      field.placeholder = 'Leave blank for default personality';
      root.append(label, field);
    }
  }
  $('participantCount').addEventListener('change', renderPersonalities);
  renderPersonalities();
  $('setupForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = $('studentName').value.trim();
    let topic = $('topicSelect').value;
    let valid = true;
    if (topic === '__custom') {
      topic = $('customTopic').value.trim();
      if (!topic) { showError($('topicError'), 'Type a topic, or pick one from the list.'); valid = false; }
    }
    if (selectedMode === 'join' && !name) {
      showError($('nameError'), 'Enter your name so the participants can address you.');
      valid = false;
    }
    if (!valid) return;

    const btn = $('startBtn');
    btn.disabled = true;
    btn.textContent = 'Seating the panel…';
    showError($('startError'), '');
    try {
      const data = await api('start', { topic, mode: selectedMode, student_name: name, length: $('length').value, participant_count: $('advanced').open ? Number($('participantCount').value) : 4, personalities: $('advanced').open ? [...$('personalities').querySelectorAll('textarea')].map(x => x.value.trim()) : [] });
      enterRoom(data);
    } catch (err) {
      showError($('startError'), err.message);
      btn.disabled = false;
      btn.innerHTML = 'Enter the discussion room <span>→</span>';
    }
  });

  // ---------------------------------------------------------------- room
  function enterRoom(data) {
    state.sessionId = data.session_id;
    state.mode = data.mode;
    state.studentName = data.student_name;
    state.agents = Object.fromEntries(data.agents.map((a) => [a.id, a]));
    state.total = data.total_turns;

    $('roomTopic').textContent = data.topic;
    $('setupView').hidden = true;
    $('roomView').hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });

    data.turns.forEach(addTurn);
    applyStatus(data);
    renderPeople();
    state.running = true;
    runLoop();
  }

  function applyStatus(data) {
    state.status = data;
    let label = PHASE_LABELS[data.phase] || data.phase.toUpperCase();
    if (data.phase === 'discussion' && state.mode === 'join') {
      label += ` · ROUND ${Math.min(Math.max(data.round, 1), data.rounds)}/${data.rounds}`;
    }
    $('phaseChip').textContent = label;
  }

  function updateProgress() {
    const done = state.turns.filter((t) => t.id !== 'moderator').length;
    $('progress').textContent = `${Math.min(done, state.total)} / ${state.total}`;
    $('progressFill').style.width = `${Math.min(100, (100 * done) / state.total)}%`;
  }

  function personRow(id, name, color, subtitle, model, speakingId) {
    const li = el('li', `person${id === speakingId ? ' speaking' : ''}${id === 'student' ? ' you' : ''}`);
    const avatar = el('span', 'avatar', name[0].toUpperCase());
    avatar.style.setProperty('--c', color);
    const info = el('div', 'person-info');
    info.append(el('strong', '', name), el('small', '', subtitle));
    if (model) info.append(el('span', `model-badge${model === 'demo lines' ? ' demo' : ''}`, model));
    const count = state.turns.filter((t) => t.id === id && t.kind !== 'pass').length;
    li.append(avatar, info, el('span', 'person-count', count ? `${count}×` : ''));
    return li;
  }

  function renderPeople(speakingId) {
    const list = $('peopleList');
    list.innerHTML = '';
    if (state.mode === 'join') {
      list.append(personRow('student', state.studentName, STUDENT_COLOR, 'Participant', null, speakingId));
    }
    Object.values(state.agents).forEach((a) => {
      list.append(personRow(a.id, a.name, a.color, `${a.role} · ${a.stance}`, a.model, speakingId));
    });
  }

  function addTurn(turn) {
    state.turns.push(turn);
    const feed = $('feed');

    if (turn.id === 'moderator') {
      feed.append(el('div', 'msg msg-system', turn.text));
    } else if (turn.kind === 'pass') {
      feed.append(el('div', 'msg-pass', `${state.studentName} passed`));
    } else {
      const isStudent = turn.id === 'student';
      const agent = state.agents[turn.id];
      if (agent && turn.model) agent.model = turn.model;
      const wrap = el('div', `msg${isStudent ? ' msg-student' : ''}`);
      const avatar = el('span', 'avatar', turn.name[0].toUpperCase());
      avatar.style.setProperty('--c', isStudent ? STUDENT_COLOR : agent.color);
      const bubble = el('div', 'bubble');
      const head = el('div', 'bubble-head');
      head.append(el('strong', '', isStudent ? `${turn.name} (you)` : turn.name));
      if (turn.kind === 'opening') head.append(el('span', 'tag', 'opening'));
      if (turn.kind === 'conclude' || turn.kind === 'conclusion') head.append(el('span', 'tag', 'conclusion'));
      if (!isStudent) head.append(el('span', 'bubble-model', turn.model === 'demo' ? 'demo line' : turn.model));
      bubble.append(head, el('p', '', turn.text));
      wrap.append(avatar, bubble);
      feed.append(wrap);
    }
    renderPeople(turn.id);
    feed.scrollTop = feed.scrollHeight;
    updateProgress();
  }

  function setStatus(text, thinking = false) {
    $('floorStatus').textContent = text;
    $('floorStatus').classList.toggle('thinking', thinking);
  }

  // ---------------------------------------------------------------- the live loop
  async function runLoop() {
    while (state.running) {
      if (state.status.phase === 'done') { finish(); return; }
      if (state.status.your_turn) { openYourTurn(); return; }   // loop resumes after you speak
      if (state.paused) { setStatus('Paused.'); await sleep(300); continue; }

      setStatus('The next speaker is thinking', true);
      try {
        const data = await api('step', { session_id: state.sessionId });
        if (data.busy) { await sleep(700); continue; }
        for (const turn of data.turns) {
          addTurn(turn);
          await speakTurn(turn);
        }
        applyStatus(data);
        setStatus('');
        if (!voicesOn && data.phase !== 'done' && !data.your_turn) {
          const last = data.turns[data.turns.length - 1];
          await sleep(Math.min(5000, Math.max(1200, words(last ? last.text : '') * 90)));
        }
      } catch (err) {
        setStatus(`Problem: ${err.message}`);
        state.running = false;
        $('doneText').textContent = 'Something went wrong. Start a new discussion to try again.';
        $('doneBox').hidden = false;
        return;
      }
    }
  }

  // ---------------------------------------------------------------- your turn
  const TURN_TEXT = {
    opening: ['Your opening statement',
      'State your stance on the topic and one strong reason. 2–3 sentences is ideal.'],
    discussion: ['Your turn to speak',
      'Respond to a point someone made (use their name), then add your own argument or example. Or pass this round.'],
    conclusion: ['Conclude the discussion',
      'Summarise the main points from both sides in 3–4 sentences. Concluding is a strong leadership signal. If you pass, an AI participant concludes.'],
  };

  function openYourTurn() {
    const [title, hint] = TURN_TEXT[state.status.phase] || ['Your turn', ''];
    $('turnTitle').textContent = state.status.phase === 'discussion'
      ? `${title} · round ${state.status.round + 1} of ${state.status.rounds}` : title;
    $('turnHint').textContent = hint;
    $('passBtn').textContent = state.status.phase === 'conclusion' ? 'Let AI conclude' : 'Pass';
    setStatus('');
    renderPeople('student');
    $('yourTurn').hidden = false;
    $('messageInput').focus();
    $('yourTurn').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function submitTurn(text) {
    stopListening();
    $('speakBtn').disabled = true;
    $('passBtn').disabled = true;
    showError($('speakError'), '');
    try {
      const data = await api('speak', { session_id: state.sessionId, text });
      $('messageInput').value = '';
      $('yourTurn').hidden = true;
      for (const turn of data.turns) {
        addTurn(turn);
        await speakTurn(turn);
      }
      applyStatus(data);
      await sleep(900);
      runLoop();
    } catch (err) {
      showError($('speakError'), err.message);
    } finally {
      $('speakBtn').disabled = false;
      $('passBtn').disabled = false;
    }
  }

  $('speakBtn').addEventListener('click', () => {
    const text = $('messageInput').value.trim();
    if (!text) { showError($('speakError'), 'Type what you want to say, or press Pass.'); return; }
    submitTurn(text);
  });
  $('passBtn').addEventListener('click', () => submitTurn(''));
  // ---------------------------------------------------------------- voice input
  // Offline: record here, transcribe with Whisper on our server.
  // Without the offline model: the browser's speech service (needs internet).
  const offline = document.body.dataset;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const useLocalStt = offline.localStt === '1' && !!window.MediaRecorder && !!navigator.mediaDevices?.getUserMedia;
  const MIC_LABEL = '🎤 Speak aloud';
  let recognizer = null;
  let listening = false;
  let finalText = '';
  let micRecorder = null;
  let micTake = 0;      // changes whenever a take is thrown away
  let micTimer = null;

  function micIdle() {
    listening = false;
    clearTimeout(micTimer);
    $('micBtn').textContent = MIC_LABEL;
    $('micBtn').disabled = false;
    $('speakBtn').disabled = false;
  }

  function stopListening() {
    micTake += 1;
    if (micRecorder && micRecorder.state !== 'inactive') micRecorder.stop();
    if (recognizer && listening) recognizer.abort();   // abort = stop AND throw away unfinished words
    finalText = '';
    micIdle();
    setStatus('');
  }

  async function startRecording() {
    const take = ++micTake;
    showError($('speakError'), '');
    $('micBtn').disabled = true;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      micIdle();
      showError($('speakError'), err.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Click the lock icon in the address bar to allow it.'
        : 'No microphone could be opened. Check that one is connected.');
      return;
    }
    const release = () => stream.getTracks().forEach((t) => t.stop());
    if (take !== micTake) { release(); return; }

    const chunks = [];
    micRecorder = new MediaRecorder(stream);
    micRecorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    micRecorder.onstop = async () => {
      release();
      if (take !== micTake) return;
      $('micBtn').textContent = 'Transcribing…';
      $('micBtn').disabled = true;
      $('speakBtn').disabled = true;
      setStatus('Turning your speech into text', true);
      try {
        const body = new FormData();
        body.append('audio', new Blob(chunks), 'speech.webm');
        const res = await fetch('/gd/transcribe', { method: 'POST', body });
        const data = await res.json().catch(() => ({ message: 'Unexpected server response.' }));
        if (take !== micTake) return;
        if (!res.ok || !data.ok) throw new Error(data.message || 'Transcription failed.');
        if (!data.text) throw new Error('No speech heard. Try again, a little closer to the mic.');
        $('messageInput').value = `${$('messageInput').value} ${data.text}`.trim().slice(0, 1200);
      } catch (err) {
        if (take === micTake) showError($('speakError'), err.message);
      }
      if (take === micTake) { micIdle(); setStatus(''); }
    };
    micRecorder.start();
    listening = true;
    $('micBtn').disabled = false;
    $('speakBtn').disabled = true;
    $('micBtn').textContent = '■ Stop and transcribe';
    setStatus('Listening… press Stop when you finish.');
    micTimer = setTimeout(() => micRecorder.state !== 'inactive' && micRecorder.stop(), 120000);
  }

  if (useLocalStt) {
    $('micBtn').addEventListener('click', () => {
      if (listening) { listening = false; if (micRecorder.state !== 'inactive') micRecorder.stop(); return; }
      startRecording();
    });
  } else if (!SpeechRecognition) {
    $('micBtn').hidden = true;            // this browser can't do speech-to-text
  } else {
    recognizer = new SpeechRecognition();
    recognizer.lang = 'en-IN';            // Indian English
    recognizer.continuous = true;         // keep listening until you press Stop
    recognizer.interimResults = true;     // show words while you're still talking

    recognizer.onresult = (event) => {
      if (!listening) return;   // ignore late results after we stopped
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalText += piece + ' ';
        else interim += piece;
      }
      $('messageInput').value = (finalText + interim).trim();
    };

    recognizer.onend = () => {
      listening = false;
      $('micBtn').textContent = '🎤 Speak aloud';
    };

        recognizer.onerror = (e) => {
      const tips = {
        'network': 'The online speech service is unreachable. Run python setup_offline.py once to use offline speech-to-text.',
        'not-allowed': 'Microphone access was blocked. Click the lock icon in the address bar to allow it.',
        'no-speech': 'No speech heard. Try again, a little closer to the mic.',
      };
      showError($('speakError'), tips[e.error] || `Mic problem: ${e.error}`);
    };

    $('micBtn').addEventListener('click', () => {
      if (listening) { recognizer.stop(); return; }
      finalText = $('messageInput').value ? $('messageInput').value + ' ' : '';
      recognizer.start();
      listening = true;
      $('micBtn').textContent = '■ Stop';
    });
  }

  // ---------------------------------------------------------------- voice output
  const synth = window.speechSynthesis;
  const useLocalTts = document.body.dataset.localTts === '1';
  let voicesOn = useLocalTts || !!synth;
  let voices = [];

  function loadVoices() {
    voices = synth.getVoices().filter((v) => v.lang.startsWith('en'));
  }
  if (synth) {
    loadVoices();
    synth.onvoiceschanged = loadVoices;   // Chrome loads its voices a moment after the page
  } else if (!useLocalTts) {
    $('voiceBtn').hidden = true;
  }

  // Each speaker gets a different voice, pitch and speed
  const VOICE_STYLE = {
    moderator: { pick: 0, pitch: 1.0, rate: 1.0 },
    rohan:     { pick: 1, pitch: 0.8, rate: 1.1 },
    priya:     { pick: 2, pitch: 1.2, rate: 1.0 },
    arjun:     { pick: 3, pitch: 0.9, rate: 1.05 },
    meera:     { pick: 4, pitch: 1.3, rate: 0.95 },
  };

  function speakWithBrowser(turn) {
    return new Promise((resolve) => {
      if (!synth) return resolve();
      const idx = Object.keys(state.agents).indexOf(turn.id);
      const style = VOICE_STYLE[turn.id] || (idx >= 0 ? {pick: idx+1, pitch: 0.85 + idx*0.07, rate: 1} : VOICE_STYLE.moderator);
      const utter = new SpeechSynthesisUtterance(turn.text);
      if (voices.length) utter.voice = voices[style.pick % voices.length];
      utter.pitch = style.pitch;
      utter.rate = style.rate;
      utter.onend = resolve;     // finished speaking -> let the GD continue
      utter.onerror = resolve;   // never get stuck if speech fails
      setTimeout(resolve, 4000 + turn.text.length * 120);  // safety net: Chrome sometimes never fires onend
      speakWithBrowser.current = utter; // keep a reference, or Chrome may garbage-collect it mid-sentence
      synth.speak(utter);
    });
  }

  // Offline neural voices: one request per sentence, preparing the next while one plays.
  let stopAudio = () => {};

  async function fetchVoice(speaker, text) {
    const res = await fetch('/gd/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speaker, text }),
    });
    if (!res.ok) throw new Error('voice unavailable');
    return res.blob();
  }

  function play(blob) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      const done = () => { audio.pause(); URL.revokeObjectURL(url); resolve(); };
      stopAudio = done;
      audio.onended = done;
      audio.onerror = done;
      audio.play().catch(done);
    });
  }

  async function speakTurn(turn) {
    if (!voicesOn || turn.id === 'student' || turn.kind === 'pass') return;
    if (!useLocalTts) { await speakWithBrowser(turn); return; }
    const parts = turn.text.match(/[^.!?]+[.!?]*["']?\s*/g) || [turn.text];
    const get = (i) => (i < parts.length ? fetchVoice(turn.id, parts[i].trim()).catch(() => null) : null);
    let next = get(0);
    for (let i = 0; i < parts.length && voicesOn; i++) {
      const blob = await next;
      next = get(i + 1);
      if (!blob) {
        if (i === 0) await speakWithBrowser(turn);   // fall back to the browser voice
        return;
      }
      if (voicesOn) await play(blob);
    }
  }

  $('voiceBtn').addEventListener('click', () => {
    voicesOn = !voicesOn;
    if (!voicesOn) { stopAudio(); if (synth) synth.cancel(); }   // stop talking right away
    $('voiceBtn').textContent = voicesOn ? '🔊 Voices on' : '🔇 Voices off';
  });

  window.addEventListener('beforeunload', () => synth && synth.cancel());
  $('messageInput').addEventListener('input', () => showError($('speakError'), ''));
  $('messageInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      $('speakBtn').click();
    }
  });

  // ---------------------------------------------------------------- end
  function finish() {
    state.running = false;
    setStatus('');
    renderPeople();
    $('pauseBtn').disabled = true;
    $('doneText').textContent = state.mode === 'join'
      ? 'Nice work. Your participation report is below.'
      : 'Try joining the next one yourself.';
    if (state.mode === 'join') loadReport();
    $('doneBox').hidden = false;
  }

  function listColumn(title, items, className) {
    const column = el('div');
    const list = el('ul', className);
    items.forEach((item) => list.append(el('li', '', item)));
    column.append(el('h3', '', title), list);
    return column;
  }

  async function loadReport() {
    const root = $('reportBox');
    root.hidden = false;
    root.replaceChildren(el('p', 'gd-report-note', 'Scoring your discussion… a local model can take a minute.'));
    try {
      const { report } = await api('report', { session_id: state.sessionId });
      const circle = el('div', 'score-circle');
      circle.append(el('strong', '', String(report.score)), el('small', '', '/100'));
      const intro = el('div');
      intro.append(el('h2', '', 'Your GD score'), el('p', '', report.summary));
      const top = el('div', 'score-area');
      top.append(circle, intro);
      const bars = el('div', 'gd-breakdown');
      report.breakdown.forEach((item) => {
        const bar = el('progress');
        bar.max = 20;
        bar.value = item.score;
        bars.append(el('span', '', item.name), bar, el('span', '', `${item.score}/20`));
      });
      const grid = el('div', 'report-grid');
      grid.append(listColumn('What is working', report.strengths, 'good'), listColumn('What to improve', report.improvements, 'improve'));
      const m = report.metrics;
      root.replaceChildren(top, bars, grid, el('p', 'gd-report-note',
        `You spoke ${m.turns} time(s), ${m.words} words (${m.share}% of the discussion), passed ${m.passes} time(s). ${report.mode}. A practice aid, not a hiring decision.`));
    } catch (err) {
      const retry = el('button', 'btn btn-quiet', 'Try again');
      retry.type = 'button';
      retry.addEventListener('click', loadReport);
      root.replaceChildren(el('p', 'gd-report-note', `Could not create the report: ${err.message}`), retry);
    }
  }

  $('pauseBtn').addEventListener('click', () => {
    state.paused = !state.paused;
    $('pauseBtn').textContent = state.paused ? '▶ Resume' : '❚❚ Pause';
  });
  $('againBtn').addEventListener('click', () => window.location.reload());
})();
