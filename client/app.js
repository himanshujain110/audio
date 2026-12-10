(() => {
  "use strict";

  const els = {
    clockLabel: document.getElementById("clockLabel"),
    loginPanel: document.getElementById("loginPanel"),
    loginForm: document.getElementById("loginForm"),
    authHint: document.getElementById("authHint"),
    nameField: document.getElementById("nameField"),
    nameInput: document.getElementById("nameInput"),
    emailInput: document.getElementById("emailInput"),
    passwordInput: document.getElementById("passwordInput"),
    authSubmit: document.getElementById("authSubmit"),
    authSwitch: document.getElementById("authSwitch"),
    loginError: document.getElementById("loginError"),
    mainPanel: document.getElementById("mainPanel"),
    selfId: document.getElementById("selfId"),
    selfEmail: document.getElementById("selfEmail"),
    selfAvatar: document.getElementById("selfAvatar"),
    logoutBtn: document.getElementById("logoutBtn"),
    dialer: document.getElementById("dialer"),
    callForm: document.getElementById("callForm"),
    targetInput: document.getElementById("targetInput"),
    callBtn: document.getElementById("callBtn"),
    callStatus: document.getElementById("callStatus"),
    outgoingPanel: document.getElementById("outgoingPanel"),
    outgoingTarget: document.getElementById("outgoingTarget"),
    outgoingAvatar: document.getElementById("outgoingAvatar"),
    cancelBtn: document.getElementById("cancelBtn"),
    inCallPanel: document.getElementById("inCallPanel"),
    inCallPeer: document.getElementById("inCallPeer"),
    inCallAvatar: document.getElementById("inCallAvatar"),
    callTimer: document.getElementById("callTimer"),
    muteBtn: document.getElementById("muteBtn"),
    endBtn: document.getElementById("endBtn"),
    incomingBanner: document.getElementById("incomingBanner"),
    incomingFrom: document.getElementById("incomingFrom"),
    incomingAvatar: document.getElementById("incomingAvatar"),
    pickupBtn: document.getElementById("pickupBtn"),
    cutBtn: document.getElementById("cutBtn"),
    recordingsList: document.getElementById("recordingsList"),
    recordingsEmpty: document.getElementById("recordingsEmpty"),
    refreshRecordingsBtn: document.getElementById("refreshRecordingsBtn"),
    onlineCount: document.getElementById("onlineCount"),
    onlineEmpty: document.getElementById("onlineEmpty"),
    onlineList: document.getElementById("onlineList"),
    remoteAudio: document.getElementById("remoteAudio"),
  };

  function initials(name) {
    const s = String(name || "?").trim();
    if (!s) return "?";
    const parts = s.split(/[\s_-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return s.slice(0, 2).toUpperCase();
  }

  function setAvatar(el, name) {
    if (el) el.textContent = initials(name);
  }

  function tickClock() {
    if (!els.clockLabel) return;
    const d = new Date();
    els.clockLabel.textContent = d.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }
  tickClock();
  setInterval(tickClock, 15_000);

  function switchTab(tab) {
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.hidden = panel.dataset.tab !== tab;
      panel.classList.toggle("active", panel.dataset.tab === tab);
    });
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tabBtn === tab);
    });
    // Playback links expire, so fetch fresh ones whenever Records opens.
    if (tab === "records") void loadRecordings();
  }

  document.querySelectorAll("[data-tab-btn]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tabBtn));
  });

  const socket = io({ transports: ["websocket", "polling"] });

  const AUTH_TOKEN_KEY = "audioAuthToken";

  const state = {
    token: localStorage.getItem(AUTH_TOKEN_KEY),
    authMode: "login",
    userId: null,
    name: null,
    email: null,
    iceServers: [],
    callId: null,
    peerId: null,
    role: null,
    muted: false,
    timerStartedAt: null,
    timerInterval: null,
    pc: null,
    localStream: null,
    remoteDescriptionSet: false,
    pendingIce: [],
    /** Prevents duplicate hangup emits / UI resets */
    ending: false,
    recordingsRefreshTimer: null,
    /** Last presence snapshot for re-paint */
    lastOnlineUsers: [],
  };

  function isActiveCall(callId) {
    return Boolean(callId && state.callId === callId);
  }

  // ---------------------------------------------------------------------------
  // Ringtone (Web Audio API)
  // ---------------------------------------------------------------------------

  let audioCtx = null;
  let ringtoneTimer = null;
  let ringtoneNodes = [];

  function ensureAudioCtx() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") {
      void audioCtx.resume();
    }
    return audioCtx;
  }

  function stopRingtone() {
    if (ringtoneTimer) {
      clearInterval(ringtoneTimer);
      ringtoneTimer = null;
    }
    for (const node of ringtoneNodes) {
      try {
        node.stop?.();
        node.disconnect?.();
      } catch {
        /* already stopped */
      }
    }
    ringtoneNodes = [];
  }

  // Peak gain per oscillator. Two tones are summed, so keep it <= 0.45 to avoid clipping.
  const RINGTONE_VOLUME = 0.4;

  function playRingBurst(ctx) {
    const freqs = [880, 988];
    // Two rings per burst ("ring-ring"), each held long enough to be clearly audible.
    for (const offset of [0, 0.5]) {
      const start = ctx.currentTime + offset;
      for (const freq of freqs) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(RINGTONE_VOLUME, start + 0.02);
        gain.gain.setValueAtTime(RINGTONE_VOLUME, start + 0.3);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.45);
        ringtoneNodes.push(osc, gain);
      }
    }
  }

  function startRingtone() {
    stopRingtone();
    const ctx = ensureAudioCtx();
    playRingBurst(ctx);
    ringtoneTimer = setInterval(() => playRingBurst(ctx), 1800);
  }

  // ---------------------------------------------------------------------------
  // UI helpers
  // ---------------------------------------------------------------------------


  function setCallStatus(text, kind = "") {
    els.callStatus.textContent = text || "";
    els.callStatus.className = `status-line${kind ? ` ${kind}` : ""}`;
  }

  function showLoginError(message) {
    els.loginError.hidden = !message;
    els.loginError.textContent = message || "";
  }

  function formatTimer(ms) {
    const total = Math.floor(ms / 1000);
    const m = String(Math.floor(total / 60)).padStart(2, "0");
    const s = String(total % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function startTimer() {
    stopTimer();
    state.timerStartedAt = Date.now();
    els.callTimer.textContent = "00:00";
    state.timerInterval = setInterval(() => {
      els.callTimer.textContent = formatTimer(Date.now() - state.timerStartedAt);
    }, 250);
  }

  function stopTimer() {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
    state.timerStartedAt = null;
  }

  function setMuted(muted) {
    state.muted = muted;
    els.muteBtn.setAttribute("aria-pressed", muted ? "true" : "false");
    els.muteBtn.textContent = muted ? "Muted" : "Mic";
    if (state.localStream) {
      for (const track of state.localStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
  }

  function showOutgoing(peerId) {
    els.outgoingPanel.hidden = false;
    els.inCallPanel.hidden = true;
    els.incomingBanner.hidden = true;
    els.outgoingTarget.textContent = peerId;
    setAvatar(els.outgoingAvatar, peerId);
  }

  function showIncoming(from) {
    els.incomingFrom.textContent = from;
    els.incomingBanner.hidden = false;
    setAvatar(els.incomingAvatar, from);
    startRingtone();
  }

  function hideIncoming() {
    els.incomingBanner.hidden = true;
    stopRingtone();
  }

  function showInCall(peerId) {
    hideIncoming();
    els.outgoingPanel.hidden = true;
    els.inCallPanel.hidden = false;
    els.inCallPeer.textContent = peerId;
    setAvatar(els.inCallAvatar, peerId);
    setMuted(false);
    startTimer();
  }

  function resetCallUi(statusText = "", kind = "") {
    stopRingtone();
    stopTimer();
    hideIncoming();
    els.outgoingPanel.hidden = true;
    els.inCallPanel.hidden = true;
    els.callBtn.disabled = false;
    els.pickupBtn.disabled = false;
    setMuted(false);
    state.callId = null;
    state.peerId = null;
    state.role = null;
    setCallStatus(statusText, kind);
    renderOnlineUsers(state.lastOnlineUsers);
  }

  function stopLocalStream() {
    if (!state.localStream) return;
    for (const track of state.localStream.getTracks()) track.stop();
    state.localStream = null;
  }

  function cleanupPeerConnection() {
    state.remoteDescriptionSet = false;
    state.pendingIce = [];
    if (state.pc) {
      try {
        state.pc.onicecandidate = null;
        state.pc.ontrack = null;
        state.pc.onconnectionstatechange = null;
        state.pc.close();
      } catch {
        /* ignore */
      }
      state.pc = null;
    }
    els.remoteAudio.srcObject = null;
  }

  function cleanupMedia() {
    cleanupPeerConnection();
    stopLocalStream();
  }

  function micErrorMessage(err) {
    const name = err?.name || "";
    if (!window.isSecureContext) {
      return "Microphone needs HTTPS or localhost (open via https:// or http://localhost)";
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      return "This browser cannot access the microphone";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "No microphone found";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "Microphone is in use by another app";
    }
    if (name === "OverconstrainedError") {
      return "Microphone settings not supported";
    }
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "Microphone blocked — allow it for this site in browser settings";
    }
    return err?.message || "Microphone access failed";
  }

  /**
   * Must run from a click/tap on Safari/macOS. Socket callbacks are not a gesture.
   */
  async function acquireMicrophone() {
    const live = state.localStream
      ?.getAudioTracks()
      .some((t) => t.readyState === "live");
    if (live) return state.localStream;

    stopLocalStream();

    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw Object.assign(new Error(micErrorMessage({})), {
        name: "SecurityError",
      });
    }

    const attempts = [
      {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      },
      { audio: true, video: false },
    ];

    let lastErr;
    for (const constraints of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        state.localStream = stream;
        return stream;
      } catch (err) {
        lastErr = err;
        if (
          err?.name === "NotAllowedError" ||
          err?.name === "PermissionDeniedError" ||
          err?.name === "NotFoundError"
        ) {
          break;
        }
      }
    }
    throw lastErr || new Error("Microphone access failed");
  }

  function renderOnlineUsers(users) {
    const list = Array.isArray(users) ? users : [];
    state.lastOnlineUsers = list;
    els.onlineList.innerHTML = "";

    const others = list.filter((entry) => entry.userId !== state.userId);
    els.onlineCount.textContent = String(others.length);

    if (!others.length) {
      els.onlineEmpty.hidden = false;
      els.onlineEmpty.textContent = state.userId
        ? "No one else here yet."
        : "No contacts yet.";
      return;
    }

    els.onlineEmpty.hidden = true;

    for (const entry of others) {
      const userId = entry.userId;
      const busy = Boolean(entry.busy);

      const li = document.createElement("li");
      li.className = "online-item";

      const left = document.createElement("div");
      left.className = "online-user";

      const wrap = document.createElement("div");
      wrap.className = "avatar-wrap";
      const av = document.createElement("span");
      av.className = "avatar";
      av.textContent = initials(entry.name || "?");
      const dot = document.createElement("span");
      dot.className = `online-dot${busy ? " busy" : ""}`;
      dot.title = busy ? "In a call" : "Available";
      wrap.append(av, dot);

      const meta = document.createElement("div");
      meta.className = "online-meta";
      const name = document.createElement("div");
      name.className = "online-name";
      name.textContent = entry.name || "Unknown";
      meta.append(name);

      left.append(wrap, meta);
      li.append(left);

      if (!busy && !state.callId) {
        const callBtn = document.createElement("button");
        callBtn.type = "button";
        callBtn.className = "btn primary compact";
        callBtn.textContent = "Call";
        callBtn.addEventListener("click", () => {
          // Dial by id: the online list carries no emails, and names can repeat.
          switchTab("dial");
          void placeCall(userId, entry.name || "contact");
        });
        li.append(callBtn);
      } else if (busy) {
        const badge = document.createElement("span");
        badge.className = "busy-badge";
        badge.textContent = "Busy";
        li.append(badge);
      }

      els.onlineList.append(li);
    }
  }

  function scheduleRecordingsRefresh(delayMs = 1200) {
    if (state.recordingsRefreshTimer) {
      clearTimeout(state.recordingsRefreshTimer);
    }
    state.recordingsRefreshTimer = setTimeout(() => {
      state.recordingsRefreshTimer = null;
      void loadRecordings();
    }, delayMs);
  }

  function endLocalCall(statusText, kind) {
    if (state.ending && !state.callId && !state.pc) {
      if (statusText) setCallStatus(statusText, kind);
      return;
    }
    state.ending = true;
    cleanupMedia();
    resetCallUi(statusText, kind);
    state.ending = false;
    // Give the server a moment to finalize + merge recordings
    scheduleRecordingsRefresh();
  }

  function hangupAndReset(statusText, kind) {
    const callId = state.callId;
    if (callId && !state.ending) {
      socket.emit("call:end", { callId });
    }
    endLocalCall(statusText, kind);
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatWhen(ms) {
    try {
      return new Date(ms).toLocaleString();
    } catch {
      return "";
    }
  }

  function formatDuration(rec) {
    const from = rec.answeredAt;
    if (!rec.endedAt || !from) return "";
    return formatTimer(Math.max(0, rec.endedAt - from));
  }

  async function fetchCallHistory() {
    const res = await fetch("/api/calls", {
      headers: { Authorization: `Bearer ${state.token}` },
      cache: "no-store",
    });
    if (res.status === 401) {
      const err = new Error("Session expired");
      err.sessionExpired = true;
      throw err;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.calls || [];
  }

  function handleSessionExpired() {
    // Session expired or was revoked: drop the dead token and re-auth.
    logout();
    showLoginError("Session expired. Sign in again.");
  }

  async function loadRecordings() {
    if (!els.recordingsList || !state.token) return;
    try {
      renderHistory(await fetchCallHistory());
    } catch (err) {
      if (err.sessionExpired) {
        handleSessionExpired();
        return;
      }
      console.warn("loadRecordings failed", err);
      els.recordingsEmpty.hidden = false;
      els.recordingsEmpty.textContent = "Could not load call history.";
      els.recordingsList.innerHTML = "";
    }
  }

  function combinedFile(rec) {
    return (rec.files || []).find((file) =>
      /^merged\./i.test(String(file.name || "")),
    );
  }

  /** What the call looks like from this user's side: label + tone. */
  function describeCall(rec) {
    const outgoing = rec.role === "caller";
    switch (rec.status) {
      case "completed":
        return { label: outgoing ? "Outgoing call" : "Incoming call", tone: "" };
      case "missed":
        return outgoing
          ? { label: "No answer", tone: "warn" }
          : { label: "Missed call", tone: "bad" };
      case "declined":
        return { label: outgoing ? "Declined" : "You declined", tone: "warn" };
      case "cancelled":
        // The caller hung up before it was answered: missed, to the callee.
        return outgoing
          ? { label: "Cancelled", tone: "warn" }
          : { label: "Missed call", tone: "bad" };
      case "failed":
        return { label: "Call failed", tone: "bad" };
      case "ringing":
      case "connected":
        return { label: "In progress", tone: "" };
      default:
        return { label: "Call", tone: "" };
    }
  }

  /**
   * Playback URLs expire (15 min). When a player fails, fetch a fresh URL
   * for that call and resume where it stopped. Once per failure, so a
   * missing file cannot loop.
   */
  function attachUrlRefresh(audio, callId) {
    let retried = false;
    audio.addEventListener("playing", () => {
      retried = false;
    });
    audio.addEventListener("error", async () => {
      if (retried || !state.token) return;
      retried = true;
      const resumeAt = audio.currentTime || 0;
      try {
        const calls = await fetchCallHistory();
        const fresh = combinedFile(calls.find((c) => c.callId === callId) || {});
        if (!fresh) return;
        audio.src = fresh.url;
        if (resumeAt > 0) {
          audio.addEventListener(
            "loadedmetadata",
            () => {
              audio.currentTime = resumeAt;
            },
            { once: true },
          );
        }
        // May be blocked without a fresh click; then Play works again.
        await audio.play().catch(() => undefined);
      } catch (err) {
        if (err.sessionExpired) handleSessionExpired();
        else console.warn("refresh recording URL failed", err);
      }
    });
  }

  function renderHistory(calls) {
    els.recordingsList.innerHTML = "";

    if (!calls.length) {
      els.recordingsEmpty.hidden = false;
      els.recordingsEmpty.textContent =
        "No calls yet. Your calls and recordings will show up here.";
      return;
    }

    els.recordingsEmpty.hidden = true;

    for (const rec of calls) {
      const { label, tone } = describeCall(rec);
      const file = combinedFile(rec);

      const card = document.createElement("article");
      card.className = "recording-card";

      const header = document.createElement("header");
      const who = document.createElement("div");
      const nameEl = document.createElement("p");
      nameEl.className = "recording-id";
      nameEl.textContent = rec.peerName || "Unknown";
      nameEl.title = rec.callId;
      const statusEl = document.createElement("p");
      statusEl.className = `call-status-label${tone ? ` ${tone}` : ""}`;
      statusEl.textContent = label;
      who.append(nameEl, statusEl);

      const side = document.createElement("div");
      side.className = "call-side";
      const timeEl = document.createElement("p");
      timeEl.className = "recording-time";
      const duration = formatDuration(rec);
      timeEl.textContent =
        formatWhen(rec.startedAt) + (duration ? ` · ${duration}` : "");
      side.append(timeEl);

      if (rec.peerId && rec.status !== "ringing" && rec.status !== "connected") {
        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "btn ghost compact";
        backBtn.textContent = "Call back";
        backBtn.disabled = Boolean(state.callId);
        backBtn.addEventListener("click", () => {
          switchTab("dial");
          void placeCall(rec.peerId, rec.peerName || "contact");
        });
        side.append(backBtn);
      }

      header.append(who, side);
      card.append(header);

      if (file) {
        const row = document.createElement("div");
        row.className = "recording-file";
        const fileLabel = document.createElement("label");
        fileLabel.textContent = `Recording · ${formatBytes(file.size)}`;
        const audio = document.createElement("audio");
        audio.controls = true;
        audio.controlsList.add("nodownload");
        audio.preload = "none";
        audio.src = file.url;
        audio.addEventListener("contextmenu", (event) => event.preventDefault());
        attachUrlRefresh(audio, rec.callId);
        row.append(fileLabel, audio);
        card.append(row);
      }

      els.recordingsList.append(card);
    }
  }

  // ---------------------------------------------------------------------------
  // WebRTC
  // ---------------------------------------------------------------------------

  async function flushPendingIce(pc) {
    const queued = state.pendingIce.splice(0);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch (err) {
        console.warn("queued ICE failed", err);
      }
    }
  }

  async function startWebRtc(callId) {
    cleanupPeerConnection();
    state.callId = callId;

    let stream;
    try {
      stream = await acquireMicrophone();
    } catch (err) {
      console.error("getUserMedia failed", err);
      hangupAndReset(micErrorMessage(err), "bad");
      return;
    }

    if (!isActiveCall(callId)) {
      stopLocalStream();
      return;
    }

    if (state.muted) {
      for (const track of stream.getAudioTracks()) track.enabled = false;
    }

    const pc = new RTCPeerConnection({ iceServers: state.iceServers });
    state.pc = pc;
    state.remoteDescriptionSet = false;

    for (const track of stream.getTracks()) {
      pc.addTrack(track, stream);
    }

    pc.ontrack = (ev) => {
      const [remoteStream] = ev.streams;
      els.remoteAudio.srcObject =
        remoteStream || new MediaStream([ev.track]);
      void els.remoteAudio.play().catch(() => {
        /* autoplay may require gesture — already had one on accept */
      });
    };

    pc.onicecandidate = (ev) => {
      if (!state.callId) return;
      socket.emit("webrtc:ice-candidate", {
        callId: state.callId,
        candidate: ev.candidate
          ? {
              candidate: ev.candidate.candidate,
              sdpMid: ev.candidate.sdpMid,
              sdpMLineIndex: ev.candidate.sdpMLineIndex,
              usernameFragment: ev.candidate.usernameFragment,
            }
          : null,
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc !== state.pc) return;
      if (pc.connectionState === "failed") {
        hangupAndReset("Connection failed", "bad");
      }
    };

    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      if (!isActiveCall(callId) || state.pc !== pc) return;
      await pc.setLocalDescription(offer);
      socket.emit("webrtc:offer", {
        callId,
        sdp: offer.sdp,
      });
      setCallStatus("Connecting audio…", "warn");
    } catch (err) {
      console.error("createOffer failed", err);
      if (isActiveCall(callId)) {
        hangupAndReset("WebRTC setup failed", "bad");
      }
    }
  }

  socket.on("webrtc:answer", async ({ callId, sdp }) => {
    if (!state.pc || !isActiveCall(callId)) return;
    try {
      await state.pc.setRemoteDescription({ type: "answer", sdp });
      state.remoteDescriptionSet = true;
      await flushPendingIce(state.pc);
      if (isActiveCall(callId)) setCallStatus("Connected", "ok");
    } catch (err) {
      console.error("setRemoteDescription failed", err);
      if (isActiveCall(callId)) {
        hangupAndReset("WebRTC negotiation failed", "bad");
      }
    }
  });

  socket.on("webrtc:ice-candidate", async ({ callId, candidate }) => {
    if (!state.pc || !isActiveCall(callId)) return;
    if (!state.remoteDescriptionSet) {
      if (candidate && state.pendingIce.length < 64) {
        state.pendingIce.push(candidate);
      }
      return;
    }
    try {
      if (candidate) {
        await state.pc.addIceCandidate(candidate);
      } else {
        await state.pc.addIceCandidate();
      }
    } catch (err) {
      console.warn("addIceCandidate failed", err);
    }
  });

  // ---------------------------------------------------------------------------
  // Socket connection
  // ---------------------------------------------------------------------------

  socket.on("connect", () => {
    if (state.token) {
      socket.emit("user:register", { token: state.token });
    }
  });

  socket.on("disconnect", () => {
    stopRingtone();
    if (state.callId || state.pc) {
      endLocalCall("Disconnected", "bad");
    } else if (state.userId) {
      setCallStatus("Disconnected", "bad");
    }
  });

  socket.on("connect_error", () => {
    if (state.userId) {
      setCallStatus("Connection error", "bad");
    } else if (state.token) {
      els.authSubmit.disabled = false;
      setAuthMode(state.authMode);
      showLoginError("Connection error");
    }
  });

  window.addEventListener("pagehide", () => {
    if (state.callId) {
      socket.emit("call:end", { callId: state.callId });
    }
  });

  // ---------------------------------------------------------------------------
  // Presence
  // ---------------------------------------------------------------------------

  function setAuthMode(mode) {
    state.authMode = mode === "register" ? "register" : "login";
    const isRegister = state.authMode === "register";
    els.nameField.hidden = !isRegister;
    els.nameInput.required = isRegister;
    els.authHint.textContent = isRegister
      ? "Create an account with your name, email, and password."
      : "Sign in with your email and password.";
    els.authSubmit.textContent = isRegister ? "Create account" : "Sign in";
    els.authSwitch.textContent = isRegister
      ? "Already have an account? Sign in"
      : "Create an account";
    els.passwordInput.autocomplete = isRegister
      ? "new-password"
      : "current-password";
    showLoginError("");
  }

  function showSignedIn({ userId, name, email, iceServers }) {
    state.userId = userId;
    state.name = name;
    state.email = email;
    state.iceServers = iceServers || [];
    els.selfId.textContent = name || userId;
    els.selfEmail.textContent = email || "";
    setAvatar(els.selfAvatar, name || userId);
    els.loginPanel.hidden = true;
    els.mainPanel.hidden = false;
    els.authSubmit.disabled = false;
    els.passwordInput.value = "";
    switchTab("contacts");
    setCallStatus("Ready to call");
    void loadRecordings();
  }

  function logout() {
    const token = state.token;
    state.token = null;
    state.userId = null;
    state.name = null;
    state.email = null;
    localStorage.removeItem(AUTH_TOKEN_KEY);
    els.recordingsList.innerHTML = "";
    if (token) socket.emit("user:logout");
    endLocalCall("");
    els.mainPanel.hidden = true;
    els.loginPanel.hidden = false;
    els.passwordInput.value = "";
    setAuthMode("login");
  }

  els.authSwitch.addEventListener("click", () => {
    setAuthMode(state.authMode === "login" ? "register" : "login");
  });

  els.logoutBtn.addEventListener("click", () => {
    logout();
  });

  els.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    showLoginError("");
    const isRegister = state.authMode === "register";
    const name = els.nameInput.value.trim();
    const email = els.emailInput.value.trim();
    const password = els.passwordInput.value;
    if (!email || !password) return;
    if (isRegister && !name) {
      showLoginError("Name is required");
      return;
    }

    ensureAudioCtx();
    els.authSubmit.disabled = true;
    els.authSwitch.disabled = true;
    els.authSubmit.textContent = isRegister ? "Creating account…" : "Signing in…";

    try {
      const res = await fetch(isRegister ? "/api/auth/register" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isRegister ? { name, email, password } : { email, password },
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        els.authSubmit.disabled = false;
        els.authSwitch.disabled = false;
        els.authSubmit.textContent = isRegister ? "Create account" : "Sign in";
        showLoginError(data.error || "Could not sign in");
        return;
      }

      state.token = data.token;
      localStorage.setItem(AUTH_TOKEN_KEY, data.token);
      els.authSwitch.disabled = false;
      if (socket.connected) {
        socket.emit("user:register", { token: data.token });
      }
    } catch {
      els.authSubmit.disabled = false;
      els.authSwitch.disabled = false;
      els.authSubmit.textContent = isRegister ? "Create account" : "Sign in";
      showLoginError("Could not reach the server");
    }
  });

  socket.on("user:registered", ({ userId, name, email, iceServers }) => {
    showSignedIn({ userId, name, email, iceServers });
  });

  els.refreshRecordingsBtn?.addEventListener("click", () => {
    void loadRecordings();
  });

  socket.on("users:online", ({ users }) => {
    renderOnlineUsers(users);
  });

  socket.on("user:error", ({ message }) => {
    if (!state.userId) {
      if (/session expired|sign in required/i.test(message)) {
        state.token = null;
        localStorage.removeItem(AUTH_TOKEN_KEY);
      }
      els.authSubmit.disabled = false;
      els.authSwitch.disabled = false;
      els.authSubmit.textContent =
        state.authMode === "register" ? "Create account" : "Sign in";
      showLoginError(message);
    } else {
      if (!state.callId) els.callBtn.disabled = false;
      setCallStatus(message, "bad");
    }
  });

  // ---------------------------------------------------------------------------
  // Outgoing call
  // ---------------------------------------------------------------------------

  /**
   * @param {string} to  what the server resolves: user id, email, or name
   * @param {string} label  what to show while calling
   */
  async function placeCall(to, label) {
    if (!state.userId || state.callId || els.callBtn.disabled) return;
    if (!to) return;
    ensureAudioCtx();
    els.callBtn.disabled = true;
    setCallStatus("Checking microphone…");
    try {
      // Safari/macOS: must unlock mic during the click, not after call:accepted
      await acquireMicrophone();
    } catch (err) {
      console.error("getUserMedia failed", err);
      els.callBtn.disabled = false;
      setCallStatus(micErrorMessage(err), "bad");
      return;
    }
    setCallStatus(`Calling ${label}…`);
    socket.emit("call:initiate", { to });
  }

  els.callForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const to = els.targetInput.value.trim();
    void placeCall(to, to);
  });

  socket.on("call:ringing", ({ callId, to }) => {
    state.callId = callId;
    state.peerId = to;
    state.role = "caller";
    showOutgoing(to);
    setCallStatus("Ringing…", "warn");
  });

  socket.on("call:busy", ({ to }) => {
    stopLocalStream();
    els.callBtn.disabled = false;
    setCallStatus(`${to} is busy`, "warn");
  });

  socket.on("call:unavailable", ({ to }) => {
    stopLocalStream();
    els.callBtn.disabled = false;
    setCallStatus(`${to} is offline`, "bad");
  });

  els.cancelBtn.addEventListener("click", () => {
    if (!state.callId) return;
    socket.emit("call:reject", { callId: state.callId });
    endLocalCall("Call cancelled");
  });

  // ---------------------------------------------------------------------------
  // Incoming call
  // ---------------------------------------------------------------------------

  socket.on("call:incoming", ({ callId, from }) => {
    state.callId = callId;
    state.peerId = from;
    state.role = "callee";
    showIncoming(from);
  });

  els.pickupBtn.addEventListener("click", async () => {
    if (!state.callId) return;
    ensureAudioCtx();
    const callId = state.callId;
    els.pickupBtn.disabled = true;
    setCallStatus("Checking microphone…", "warn");
    try {
      // Safari/macOS: unlock mic on the Pick Up tap
      await acquireMicrophone();
    } catch (err) {
      console.error("getUserMedia failed", err);
      els.pickupBtn.disabled = false;
      socket.emit("call:reject", { callId });
      endLocalCall(micErrorMessage(err), "bad");
      return;
    }
    if (!isActiveCall(callId)) {
      stopLocalStream();
      els.pickupBtn.disabled = false;
      return;
    }
    socket.emit("call:accept", { callId });
  });

  els.cutBtn.addEventListener("click", () => {
    if (!state.callId) return;
    socket.emit("call:reject", { callId: state.callId });
    endLocalCall("Call declined");
  });

  // ---------------------------------------------------------------------------
  // Connected / ended
  // ---------------------------------------------------------------------------

  socket.on("call:accepted", ({ callId }) => {
    if (state.callId && state.callId !== callId) return;
    state.callId = callId;
    showInCall(state.peerId || "peer");
    setCallStatus("Connecting audio…", "warn");
    void startWebRtc(callId);
  });

  socket.on("call:rejected", ({ callId, by }) => {
    if (callId && state.callId && state.callId !== callId) return;
    if (!state.callId && !state.pc) return;
    endLocalCall(`Call rejected by ${by}`, "warn");
  });

  socket.on("call:timeout", ({ callId }) => {
    if (callId && state.callId && state.callId !== callId) return;
    if (!state.callId && !state.pc) return;
    endLocalCall("No answer (timed out)", "warn");
  });

  socket.on("call:ended", ({ callId, reason }) => {
    if (callId && state.callId && state.callId !== callId) return;
    if (!state.callId && !state.pc) return;
    const messages = {
      hangup: "Call ended",
      disconnect: "Peer disconnected",
      failed: "Call failed",
      shutdown: "Server restarting. Call ended.",
    };
    endLocalCall(
      messages[reason] || "Call ended",
      reason === "failed" || reason === "shutdown" ? "bad" : "",
    );
  });

  // ---------------------------------------------------------------------------
  // In-call controls
  // ---------------------------------------------------------------------------

  els.muteBtn.addEventListener("click", () => {
    setMuted(!state.muted);
  });

  els.endBtn.addEventListener("click", () => {
    if (!state.callId) return;
    hangupAndReset("Call ended");
  });

  if (state.token) {
    els.authSubmit.disabled = true;
    els.authSubmit.textContent = "Signing in…";
  }

  if (!window.isSecureContext) {
    showLoginError(
      "Open via http://localhost or HTTPS — browsers block the mic on plain HTTP IPs.",
    );
  }
})();
