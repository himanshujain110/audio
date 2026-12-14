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
    greetLabel: document.getElementById("greetLabel"),
    avatarPreview: document.getElementById("avatarPreview"),
    avatarResetBtn: document.getElementById("avatarResetBtn"),
    avatarToggleBtn: document.getElementById("avatarToggleBtn"),
    avatarPickerBody: document.getElementById("avatarPickerBody"),
    avatarTabs: document.getElementById("avatarTabs"),
    avatarGrid: document.getElementById("avatarGrid"),
    avatarStatus: document.getElementById("avatarStatus"),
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
    micWarning: document.getElementById("micWarning"),
    micWarningText: document.getElementById("micWarningText"),
    micWarningAction: document.getElementById("micWarningAction"),
    micBlockedBar: document.getElementById("micBlockedBar"),
    micHelp: document.getElementById("micHelp"),
    micHelpText: document.getElementById("micHelpText"),
    micHelpSteps: document.getElementById("micHelpSteps"),
    micHelpRetry: document.getElementById("micHelpRetry"),
    micHelpClose: document.getElementById("micHelpClose"),
    toast: document.getElementById("toast"),
    tabDial: document.getElementById("tabDial"),
    endBtn: document.getElementById("endBtn"),
    incomingBanner: document.getElementById("incomingBanner"),
    incomingFrom: document.getElementById("incomingFrom"),
    incomingAvatar: document.getElementById("incomingAvatar"),
    pickupBtn: document.getElementById("pickupBtn"),
    cutBtn: document.getElementById("cutBtn"),
    recordingsList: document.getElementById("recordingsList"),
    recordingsEmpty: document.getElementById("recordingsEmpty"),
    refreshRecordingsBtn: document.getElementById("refreshRecordingsBtn"),
    recordingsCount: document.getElementById("recordingsCount"),
    recordingsEmptyText: document.getElementById("recordingsEmptyText"),
    recordsFilters: document.getElementById("recordsFilters"),
    profileChip: document.getElementById("profileChip"),
    themeModeControl: document.getElementById("themeModeControl"),
    accentControl: document.getElementById("accentControl"),
    passwordForm: document.getElementById("passwordForm"),
    pwUsername: document.getElementById("pwUsername"),
    newPasswordInput: document.getElementById("newPasswordInput"),
    confirmPasswordInput: document.getElementById("confirmPasswordInput"),
    showPasswordsToggle: document.getElementById("showPasswordsToggle"),
    passwordSubmit: document.getElementById("passwordSubmit"),
    passwordStatus: document.getElementById("passwordStatus"),
    profileLogoutBtn: document.getElementById("profileLogoutBtn"),
    onlineCount: document.getElementById("onlineCount"),
    onlineEmpty: document.getElementById("onlineEmpty"),
    onlineList: document.getElementById("onlineList"),
    remoteAudio: document.getElementById("remoteAudio"),
    videoCallBtn: document.getElementById("videoCallBtn"),
    outgoingKind: document.getElementById("outgoingKind"),
    inCallKind: document.getElementById("inCallKind"),
    incomingKind: document.getElementById("incomingKind"),
    incomingLabel: document.getElementById("incomingLabel"),
    videoStage: document.getElementById("videoStage"),
    remoteVideo: document.getElementById("remoteVideo"),
    inCallLabel: document.getElementById("inCallLabel"),
    localVideo: document.getElementById("localVideo"),
    cameraBtn: document.getElementById("cameraBtn"),
    flipBtn: document.getElementById("flipBtn"),
    netIndicator: document.getElementById("netIndicator"),
    netIndicatorText: document.getElementById("netIndicatorText"),
    netWarning: document.getElementById("netWarning"),
    netWarningText: document.getElementById("netWarningText"),
    netWarningAction: document.getElementById("netWarningAction"),
    netSheet: document.getElementById("netSheet"),
    netSheetTitle: document.getElementById("netSheetTitle"),
    netSheetText: document.getElementById("netSheetText"),
    netSheetStats: document.getElementById("netSheetStats"),
    netSheetCancel: document.getElementById("netSheetCancel"),
    netSheetVoice: document.getElementById("netSheetVoice"),
    pickupVoiceBtn: document.getElementById("pickupVoiceBtn"),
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

  /** Shows an emoji profile picture when there is one, otherwise initials. */
  function setAvatar(el, name, avatar) {
    if (!el) return;
    const emoji = typeof avatar === "string" && avatar ? avatar : "";
    el.textContent = emoji || initials(name);
    el.classList.toggle("is-emoji", Boolean(emoji));
  }

  function updateGreeting() {
    if (!els.greetLabel) return;
    const h = new Date().getHours();
    els.greetLabel.textContent =
      h < 5 ? "Good night," : h < 12 ? "Good morning," : h < 17 ? "Good afternoon," : "Good evening,";
  }

  function tickClock() {
    updateGreeting();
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
    // The emoji list can only scroll once Profile is visible: open it at
    // the group holding the current pick.
    if (tab === "profile") {
      requestAnimationFrame(() => {
        if (avatarPicker.groupId) scrollToAvatarGroup(avatarPicker.groupId, false);
      });
    }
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
    /** The other participant's emoji profile picture, if any */
    peerAvatar: null,
    /** This user's emoji profile picture, or null for initials */
    avatar: null,
    role: null,
    /** "audio" or "video": what the current call carries */
    media: "audio",
    /** Whether this user is showing their camera (video calls) */
    cameraOn: true,
    /** Whether the other person says their camera is on */
    remoteCameraOn: true,
    /** Remote picture is arriving */
    remoteVideoLive: false,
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
    /** Last call-history snapshot and the active Records filter */
    historyCalls: null,
    historyFilter: "all",
    historyLoading: false,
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

  /** Voice and Video call buttons are busy together while a call starts. */
  function setDialBusy(busy) {
    els.callBtn.disabled = busy;
    els.videoCallBtn.disabled = busy;
  }


  function setCallStatus(text, kind = "") {
    els.callStatus.textContent = text || "";
    els.callStatus.className = `status-line${kind ? ` ${kind}` : ""}`;
    // The status line lives on Dial. Anywhere else, say it in a toast,
    // except steps the call screens already show.
    if (text && !QUIET_STATUS.test(text) && !dialStatusVisible()) showToast(text, kind);
  }

  const QUIET_STATUS =
    /^(Ready to call|Checking microphone\u2026|Checking camera and microphone\u2026|Ringing\u2026|Calling .*\u2026|Connected|Connecting (audio|video)\u2026)$/;

  function dialStatusVisible() {
    const overlayOpen =
      !els.outgoingPanel.hidden || !els.inCallPanel.hidden || !els.incomingBanner.hidden;
    return !els.mainPanel.hidden && !els.tabDial.hidden && !overlayOpen;
  }

  let toastTimer = 0;

  function showToast(text, kind = "") {
    const toast = els.toast;
    toast.textContent = text;
    toast.className = `toast${kind ? ` ${kind}` : ""}`;
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, kind === "bad" ? 6000 : 4000);
  }

  function hideToast() {
    els.toast.classList.remove("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 250);
  }

  els.toast.addEventListener("click", hideToast);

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
    updateMicWarning();
  }

  // The tab title says who is calling, so a ringing Vaani call is
  // recognisable even from another tab or the taskbar.
  const BASE_TITLE = document.title;

  function setCallTitle(text) {
    document.title = text ? `${text} \u00b7 Vaani` : BASE_TITLE;
  }

  function callKindLabel() {
    return state.media === "video" ? "Video call" : "Voice call";
  }

  function showOutgoing(peerId) {
    setCallTitle(`Calling ${peerId}\u2026`);
    els.outgoingKind.textContent = callKindLabel();
    els.outgoingPanel.hidden = false;
    els.inCallPanel.hidden = true;
    els.incomingBanner.hidden = true;
    els.outgoingTarget.textContent = peerId;
    setAvatar(els.outgoingAvatar, peerId, state.peerAvatar);
  }

  function showIncoming(from) {
    const video = state.media === "video";
    setCallTitle(`${video ? "\ud83c\udfa5" : "\ud83d\udcde"} ${from} is calling\u2026`);
    els.incomingKind.textContent = video ? "Video call" : "Incoming";
    els.incomingLabel.textContent = video ? "Incoming Vaani video call" : "Incoming Vaani call";
    els.incomingFrom.textContent = from;
    els.incomingBanner.hidden = false;
    setAvatar(els.incomingAvatar, from, state.peerAvatar);
    startRingtone();
  }

  function hideIncoming() {
    els.incomingBanner.hidden = true;
    stopRingtone();
  }

  function showInCall(peerId) {
    hideIncoming();
    setCallTitle(`In call with ${peerId}`);
    els.outgoingPanel.hidden = true;
    els.inCallPanel.hidden = false;
    els.inCallPeer.textContent = peerId;
    els.inCallKind.textContent = callKindLabel();
    setAvatar(els.inCallAvatar, peerId, state.peerAvatar);
    setMuted(false);
    if (state.media === "video") showVideoStage();
    startTimer();
    startMicMonitor();
    startNetMonitor();
  }

  function resetCallUi(statusText = "", kind = "") {
    setCallTitle("");
    stopMicMonitor();
    stopNetMonitor();
    state.callNotice = null;
    els.pickupVoiceBtn.hidden = true;
    state.incomingNetCheck = null;
    stopRingtone();
    stopTimer();
    hideIncoming();
    els.outgoingPanel.hidden = true;
    els.inCallPanel.hidden = true;
    hideVideoStage();
    setDialBusy(false);
    els.pickupBtn.disabled = false;
    setMuted(false);
    state.media = "audio";
    state.callId = null;
    state.peerId = null;
    state.peerAvatar = null;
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
        state.pc.oniceconnectionstatechange = null;
        state.pc.close();
      } catch {
        /* ignore */
      }
      state.pc = null;
    }
    els.remoteAudio.srcObject = null;
    els.remoteVideo.srcObject = null;
    state.remoteVideoLive = false;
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

  // ---------------------------------------------------------------------------
  // Microphone: help when it is off, warnings while it is not being heard
  // ---------------------------------------------------------------------------

  /** Plain steps for the problem behind a getUserMedia failure. */
  function micHelpFor(err) {
    const name = err?.name || "";
    if (!window.isSecureContext || name === "SecurityError") {
      return {
        text: "Your browser only allows the microphone on a secure page.",
        steps: ["Open Vaani over https:// (or http://localhost on this computer).", "Then start the call again."],
      };
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return {
        text: "We couldn't find a microphone on this device.",
        steps: ["Plug in a headset or microphone.", "Tap Try again."],
      };
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return {
        text: "Another app is using your microphone.",
        steps: ["Close other call or recording apps (Zoom, Meet, WhatsApp…).", "Tap Try again."],
      };
    }
    return {
      text: "Vaani can't use your microphone, so the other person won't hear your voice.",
      steps: [
        "Tap the lock (or ⓘ) icon next to the web address.",
        "Set Microphone to Allow.",
        "Reload the page, or tap Try again.",
      ],
    };
  }

  function showMicHelp(err) {
    const help = micHelpFor(err);
    els.micHelpText.textContent = help.text;
    els.micHelpSteps.innerHTML = "";
    for (const step of help.steps) {
      const li = document.createElement("li");
      li.textContent = step;
      els.micHelpSteps.append(li);
    }
    hideToast(); // the sheet says it in full
    els.micHelp.hidden = false;
    els.micHelpRetry.focus();
  }

  function hideMicHelp() {
    els.micHelp.hidden = true;
  }

  els.micHelpClose.addEventListener("click", hideMicHelp);
  els.micHelp.addEventListener("click", (event) => {
    if (event.target === els.micHelp) hideMicHelp();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.micHelp.hidden) hideMicHelp();
  });

  // A tap, so Safari lets us ask again.
  els.micHelpRetry.addEventListener("click", async () => {
    els.micHelpRetry.disabled = true;
    try {
      const stream = await acquireMicrophone();
      // Only a check unless a call is using it.
      if (!state.callId) stopLocalStream();
      else if (stream) await useNewMicStream(stream);
      hideMicHelp();
      els.micBlockedBar.hidden = true;
      showToast("Microphone is on. You're good to talk.", "ok");
    } catch (err) {
      showMicHelp(err);
    } finally {
      els.micHelpRetry.disabled = false;
    }
  });

  els.micBlockedBar.addEventListener("click", () =>
    showMicHelp({ name: "NotAllowedError" }),
  );

  // Warn up front when the browser has blocked the mic for this site.
  navigator.permissions
    ?.query({ name: "microphone" })
    .then((status) => {
      const update = () => {
        els.micBlockedBar.hidden = status.state !== "denied";
      };
      update();
      status.onchange = update;
    })
    .catch(() => {
      /* not supported (e.g. some Firefox versions): the call-time help covers it */
    });

  /** Puts a fresh microphone track into the live call. */
  async function useNewMicStream(stream) {
    const track = stream.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !state.muted;
    const sender = senderFor("audio");
    if (sender) await sender.replaceTrack(track);
    startMicMonitor();
  }

  const micMon = {
    track: null,
    source: null,
    analyser: null,
    timer: 0,
    silentTicks: 0,
    silent: false,
  };

  /** Watches the mic during a call: device mute, unplugged, or pure silence. */
  function startMicMonitor() {
    stopMicMonitor();
    const track = state.localStream?.getAudioTracks()[0] || null;
    micMon.track = track;
    if (track) {
      track.addEventListener("mute", updateMicWarning);
      track.addEventListener("unmute", updateMicWarning);
      track.addEventListener("ended", updateMicWarning);
      try {
        ensureAudioCtx();
        micMon.source = audioCtx.createMediaStreamSource(new MediaStream([track]));
        micMon.analyser = audioCtx.createAnalyser();
        micMon.analyser.fftSize = 1024;
        micMon.source.connect(micMon.analyser);
        const buf = new Float32Array(micMon.analyser.fftSize);
        micMon.timer = setInterval(() => {
          // A real, working mic always has some noise; exact zeros mean the
          // device (or OS) is sending nothing at all.
          const measurable =
            audioCtx.state === "running" && !state.muted && track.enabled && !track.muted;
          let peak = 1;
          if (measurable) {
            micMon.analyser.getFloatTimeDomainData(buf);
            peak = 0;
            for (let i = 0; i < buf.length; i += 1) peak = Math.max(peak, Math.abs(buf[i]));
          }
          micMon.silentTicks = measurable && peak < 1e-5 ? micMon.silentTicks + 1 : 0;
          const silent = micMon.silentTicks >= 12; // ~6 seconds
          if (silent !== micMon.silent) {
            micMon.silent = silent;
            updateMicWarning();
          }
        }, 500);
      } catch (err) {
        console.warn("mic level monitor unavailable", err);
      }
    }
    updateMicWarning();
  }

  function stopMicMonitor() {
    clearInterval(micMon.timer);
    const track = micMon.track;
    if (track) {
      track.removeEventListener("mute", updateMicWarning);
      track.removeEventListener("unmute", updateMicWarning);
      track.removeEventListener("ended", updateMicWarning);
    }
    try {
      micMon.source?.disconnect();
    } catch {
      /* already gone */
    }
    Object.assign(micMon, {
      track: null,
      source: null,
      analyser: null,
      timer: 0,
      silentTicks: 0,
      silent: false,
    });
    if (els.micWarning) els.micWarning.hidden = true;
  }

  /** The in-call banner: says plainly when the other person can't hear you. */
  function updateMicWarning() {
    if (!els.micWarning) return;
    if (els.inCallPanel.hidden) {
      els.micWarning.hidden = true;
      return;
    }
    const track = micMon.track;
    let text = "";
    let action = "";
    if (!track || track.readyState === "ended") {
      text = "Your microphone disconnected. They can't hear you.";
      action = "Reconnect";
    } else if (state.muted) {
      text = "You're muted. They can't hear you.";
      action = "Unmute";
    } else if (track.muted) {
      text = "Your device has muted the microphone. Unmute it to be heard.";
    } else if (micMon.silent) {
      text = "No sound from your microphone. Check it isn't muted or switched off.";
    }
    els.micWarning.hidden = !text;
    els.micWarningText.textContent = text;
    els.micWarningAction.hidden = !action;
    els.micWarningAction.textContent = action;
    els.micWarningAction.dataset.action = action;
  }

  els.micWarningAction.addEventListener("click", async () => {
    const action = els.micWarningAction.dataset.action;
    if (action === "Unmute") {
      setMuted(false);
      return;
    }
    if (action === "Reconnect") {
      try {
        await useNewMicStream(await acquireMicrophone());
      } catch (err) {
        showMicHelp(err);
      }
    }
  });

  /**
   * Must run from a click/tap on Safari/macOS. Socket callbacks are not a gesture.
   */
  async function acquireMicrophone() {
    const live = state.localStream
      ?.getAudioTracks()
      .some((t) => t.readyState === "live");
    if (live) return state.localStream;

    // A new microphone must not turn the camera off mid-call.
    const keepVideo = (state.localStream?.getVideoTracks() || []).filter(
      (t) => t.readyState === "live",
    );
    for (const t of state.localStream?.getAudioTracks() || []) t.stop();
    state.localStream = keepVideo.length ? new MediaStream(keepVideo) : null;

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
        for (const t of keepVideo) stream.addTrack(t);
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
      setAvatar(av, entry.name || "?", entry.avatar);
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
          // Stay on Contacts: the call screen covers it, and it is still here after.
          void placeCall(userId, entry.name || "contact");
        });
        const videoBtn = document.createElement("button");
        videoBtn.type = "button";
        videoBtn.className = "btn ghost compact icon-btn";
        videoBtn.title = `Video call ${entry.name || "contact"}`;
        videoBtn.setAttribute("aria-label", videoBtn.title);
        videoBtn.innerHTML = ICONS.video;
        videoBtn.addEventListener("click", () => {
          void placeCall(userId, entry.name || "contact", true);
        });
        const actions = document.createElement("div");
        actions.className = "online-actions";
        actions.append(videoBtn, callBtn);
        li.append(actions);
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

  function setHistoryLoading(loading) {
    state.historyLoading = loading;
    els.refreshRecordingsBtn?.classList.toggle("spinning", loading);
    // First load: show placeholder rows instead of a blank panel.
    if (loading && !state.historyCalls) renderHistorySkeleton();
  }

  async function loadRecordings() {
    if (!els.recordingsList || !state.token) return;
    if (state.historyLoading) return;
    setHistoryLoading(true);
    try {
      state.historyCalls = await fetchCallHistory();
      renderHistory();
    } catch (err) {
      if (err.sessionExpired) {
        handleSessionExpired();
        return;
      }
      console.warn("loadRecordings failed", err);
      state.historyCalls = null;
      els.recordingsList.innerHTML = "";
      els.recordsFilters.hidden = true;
      els.recordingsCount.hidden = true;
      showHistoryEmpty("Couldn't load calls", "Check your connection and tap refresh.", true);
    } finally {
      setHistoryLoading(false);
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

  const ICONS = {
    incoming:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 7 7 17M7 9.5V17h7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    outgoing:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9.5 7H17v7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    phone:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.2 3.8c.5-.5 1.3-.5 1.7.1l1.4 2.1c.3.5.2 1.2-.2 1.6l-1 1c1.2 2.4 3.1 4.2 5.5 5.5l1-1c.4-.4 1.1-.5 1.6-.2l2.1 1.4c.6.4.6 1.2.1 1.7l-1.3 1.3c-.5.5-1.2.7-1.9.5-3.3-.8-6.3-2.9-8.7-5.3S4.1 8.3 3.3 5c-.2-.7 0-1.4.5-1.9l1.4-1.3z" fill="currentColor"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
    pause:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5.5" width="4" height="13" rx="1.2" fill="currentColor"/><rect x="13.5" y="5.5" width="4" height="13" rx="1.2" fill="currentColor"/></svg>',
    wave: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    video:
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="12.5" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.5 10.5 5-3v9l-5-3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  };

  const AVATAR_HUES = [172, 205, 260, 330, 28, 140, 190, 290];

  function avatarHue(name) {
    let h = 0;
    for (const ch of String(name || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return AVATAR_HUES[h % AVATAR_HUES.length];
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function dayKey(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }

  function dayLabel(ms) {
    const d = new Date(ms);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (dayKey(ms) === dayKey(today)) return "Today";
    if (dayKey(ms) === dayKey(yesterday)) return "Yesterday";
    const sameYear = d.getFullYear() === today.getFullYear();
    return d.toLocaleDateString([], {
      weekday: "short",
      day: "numeric",
      month: "short",
      ...(sameYear ? {} : { year: "numeric" }),
    });
  }

  function timeOfDay(ms) {
    try {
      return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch {
      return "";
    }
  }

  function clockText(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
    const total = Math.floor(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function isMissed(rec) {
    return describeCall(rec).tone === "bad";
  }

  function showHistoryEmpty(title, text, isError = false) {
    els.recordingsEmpty.hidden = false;
    els.recordingsEmpty.classList.toggle("is-error", isError);
    els.recordingsEmpty.querySelector(".empty-title").textContent = title;
    els.recordingsEmptyText.textContent = text;
  }

  function renderHistorySkeleton() {
    els.recordingsEmpty.hidden = true;
    els.recordingsList.innerHTML = "";
    const group = el("div", "call-group skeleton");
    for (let i = 0; i < 4; i += 1) {
      const row = el("div", "call-row");
      row.append(el("span", "sk sk-avatar"), el("span", "sk sk-lines"));
      group.append(row);
    }
    els.recordingsList.append(group);
  }

  function updateFilterUi(calls) {
    const counts = {
      all: calls.length,
      missed: calls.filter(isMissed).length,
      recorded: calls.filter((c) => combinedFile(c)).length,
    };
    els.recordsFilters.hidden = calls.length === 0;
    els.recordsFilters.querySelectorAll("[data-filter]").forEach((btn) => {
      const active = btn.dataset.filter === state.historyFilter;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    els.recordsFilters.querySelectorAll("[data-count]").forEach((span) => {
      const n = counts[span.dataset.count];
      span.textContent = n ? String(n) : "";
    });
    els.recordingsCount.hidden = calls.length === 0;
    els.recordingsCount.textContent = String(calls.length);
  }

  /** A compact player: play/pause, seek bar, elapsed / total. */
  function buildPlayer(rec, file) {
    const wrap = el("div", "rec-player");
    const playBtn = el("button", "rec-play");
    playBtn.type = "button";
    playBtn.setAttribute("aria-label", "Play recording");
    playBtn.innerHTML = ICONS.play;

    const body = el("div", "rec-body");
    const seek = document.createElement("input");
    seek.type = "range";
    seek.className = "rec-seek";
    seek.min = "0";
    seek.max = "1000";
    seek.value = "0";
    seek.setAttribute("aria-label", `Seek recording with ${rec.peerName || "contact"}`);

    const meta = el("div", "rec-meta");
    const timeEl = el("span", "rec-time");
    const fallback =
      rec.answeredAt && rec.endedAt ? Math.max(0, (rec.endedAt - rec.answeredAt) / 1000) : NaN;
    timeEl.textContent = Number.isFinite(fallback) ? clockText(fallback) : "0:00";
    const sizeEl = el("span", "rec-size");
    sizeEl.innerHTML = ICONS.wave;
    sizeEl.append(document.createTextNode(formatBytes(file.size)));
    meta.append(timeEl, sizeEl);
    body.append(seek, meta);

    // `audio` is whichever media element plays it: a video call gets a picture.
    const isVideo = rec.media === "video";
    const audio = document.createElement(isVideo ? "video" : "audio");
    if (isVideo) {
      audio.playsInline = true;
      audio.className = "rec-video";
      audio.title = "Double-click for full screen";
      audio.addEventListener("dblclick", () => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void audio.requestFullscreen?.().catch(() => undefined);
      });
      wrap.classList.add("has-video");
    }
    audio.preload = "none";
    audio.src = file.url;
    audio.controlsList?.add("nodownload");
    audio.addEventListener("contextmenu", (event) => event.preventDefault());
    attachUrlRefresh(audio, rec.callId);

    // MediaRecorder output often reports Infinity; fall back to call length.
    const total = () =>
      Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallback;

    const paint = () => {
      const t = total();
      const ratio = Number.isFinite(t) && t > 0 ? Math.min(1, audio.currentTime / t) : 0;
      if (!seek.matches(":active")) seek.value = String(Math.round(ratio * 1000));
      seek.style.setProperty("--progress", `${ratio * 100}%`);
      const started = audio.currentTime > 0 || !audio.paused;
      timeEl.textContent = started
        ? `${clockText(audio.currentTime)} / ${clockText(t)}`
        : clockText(t);
    };

    const setPlaying = (playing) => {
      wrap.classList.toggle("playing", playing);
      playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
      playBtn.setAttribute("aria-label", playing ? "Pause recording" : "Play recording");
    };

    playBtn.addEventListener("click", () => {
      if (audio.paused) {
        // Only one recording plays at a time.
        els.recordingsList.querySelectorAll("audio, video").forEach((other) => {
          if (other !== audio) other.pause();
        });
        wrap.classList.add("loading");
        void audio.play().catch(() => wrap.classList.remove("loading"));
      } else {
        audio.pause();
      }
    });

    seek.addEventListener("input", () => {
      const t = total();
      const ratio = Number(seek.value) / 1000;
      seek.style.setProperty("--progress", `${ratio * 100}%`);
      if (Number.isFinite(t) && t > 0) audio.currentTime = ratio * t;
    });

    audio.addEventListener("playing", () => {
      wrap.classList.remove("loading");
      wrap.classList.add("started");
      setPlaying(true);
    });
    audio.addEventListener("pause", () => setPlaying(false));
    audio.addEventListener("ended", () => {
      setPlaying(false);
      audio.currentTime = 0;
      paint();
    });
    audio.addEventListener("timeupdate", paint);
    audio.addEventListener("loadedmetadata", paint);
    audio.addEventListener("durationchange", paint);

    wrap.append(playBtn, body, audio);
    return wrap;
  }

  function buildCallRow(rec) {
    const { label, tone } = describeCall(rec);
    const outgoing = rec.role === "caller";
    const file = combinedFile(rec);
    const name = rec.peerName || "Unknown";

    const row = el("article", `call-row${tone ? ` tone-${tone}` : ""}`);
    row.title = rec.callId;

    const main = el("div", "call-row-main");

    const avatar = el("span", "avatar call-avatar", initials(name));
    avatar.style.setProperty("--hue", String(avatarHue(name)));
    setAvatar(avatar, name, rec.peerAvatar);

    const meta = el("div", "call-meta");
    const nameEl = el("p", "call-name", name);
    const sub = el("p", "call-sub");
    const dir = el("span", "call-dir");
    dir.innerHTML = outgoing ? ICONS.outgoing : ICONS.incoming;
    sub.append(dir);
    if (rec.media === "video") {
      const cam = el("span", "call-kind");
      cam.innerHTML = ICONS.video;
      cam.title = "Video call";
      sub.append(cam);
    }
    sub.append(el("span", "call-label", label));
    const duration = formatDuration(rec);
    if (duration && rec.status === "completed") {
      sub.append(el("span", "call-dot", "·"), el("span", "call-duration", duration));
    }
    if (rec.status === "ringing" || rec.status === "connected") {
      row.classList.add("live");
    }
    meta.append(nameEl, sub);

    const side = el("div", "call-side");
    side.append(el("span", "call-time", timeOfDay(rec.startedAt)));
    if (rec.peerId && rec.status !== "ringing" && rec.status !== "connected") {
      const backBtn = el("button", "call-back-btn");
      backBtn.type = "button";
      const videoBack = rec.media === "video";
      backBtn.title = `${videoBack ? "Video call" : "Call"} ${name}`;
      backBtn.setAttribute("aria-label", `${videoBack ? "Video call" : "Call"} back ${name}`);
      backBtn.innerHTML = videoBack ? ICONS.video : ICONS.phone;
      backBtn.disabled = Boolean(state.callId);
      backBtn.addEventListener("click", () => {
        void placeCall(rec.peerId, rec.peerName || "contact", videoBack);
      });
      side.append(backBtn);
    }

    main.append(avatar, meta, side);
    row.append(main);
    if (file) row.append(buildPlayer(rec, file));
    return row;
  }

  function renderHistory() {
    const calls = state.historyCalls || [];
    els.recordingsList.innerHTML = "";
    updateFilterUi(calls);

    if (!calls.length) {
      showHistoryEmpty("No calls yet", "Your calls and recordings will show up here.");
      return;
    }

    const shown = calls.filter((rec) => {
      if (state.historyFilter === "missed") return isMissed(rec);
      if (state.historyFilter === "recorded") return Boolean(combinedFile(rec));
      return true;
    });

    if (!shown.length) {
      showHistoryEmpty(
        state.historyFilter === "missed" ? "No missed calls" : "No recordings",
        state.historyFilter === "missed"
          ? "You're all caught up."
          : "Answered calls are recorded and appear here.",
      );
      return;
    }

    els.recordingsEmpty.hidden = true;

    let currentKey = null;
    let group = null;
    for (const rec of shown) {
      const key = dayKey(rec.startedAt);
      if (key !== currentKey) {
        currentKey = key;
        const section = el("section", "call-day");
        section.append(el("h3", "call-day-label", dayLabel(rec.startedAt)));
        group = el("div", "call-group");
        section.append(group);
        els.recordingsList.append(section);
      }
      group.append(buildCallRow(rec));
    }
  }

  els.recordsFilters?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-filter]");
    if (!btn || btn.dataset.filter === state.historyFilter) return;
    state.historyFilter = btn.dataset.filter;
    renderHistory();
  });

  // ---------------------------------------------------------------------------
  // WebRTC
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Video calls: camera, smooth sending, remote picture
  // ---------------------------------------------------------------------------

  /**
   * Video quality steps. On a weak line a smaller, lighter picture plays
   * smoothly where a big one would freeze and break up: the call moves down
   * a step as soon as either side has trouble, and back up after a clean
   * stretch. `needKbps` is the steady bandwidth a step wants.
   */
  const VIDEO_TIERS = [
    { id: "hd", label: "HD", needKbps: 1200, height: 720, fps: 30, maxBps: 2_500_000 },
    { id: "sd", label: "SD", needKbps: 600, height: 540, fps: 30, maxBps: 1_200_000 },
    { id: "low", label: "Low", needKbps: 300, height: 360, fps: 24, maxBps: 600_000 },
    { id: "min", label: "Data saver", needKbps: 150, height: 240, fps: 15, maxBps: 250_000 },
  ];
  const LOWEST_TIER = VIDEO_TIERS.length - 1;
  const VIDEO_MAX_BITRATE = VIDEO_TIERS[0].maxBps;
  /** The least a picture is sent at before video pauses instead. */
  const VIDEO_MIN_BITRATE = 100_000;
  const VIDEO_MAX_FPS = 30;

  /** Highest step a measured speed (kbps) carries with headroom. */
  function tierForKbps(kbps) {
    if (!Number.isFinite(kbps)) return 1;
    const i = VIDEO_TIERS.findIndex((t) => kbps * 0.8 >= t.needKbps);
    return i < 0 ? LOWEST_TIER : i;
  }

  function cameraErrorMessage(err) {
    const name = err?.name || "";
    if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No camera found";
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "Camera is in use by another app";
    }
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "Camera blocked: allow it for this site to be seen";
    }
    return "Camera could not start";
  }

  /** One camera track. Asks for 720p at 30 fps and settles for less. */
  async function getCamera(extra = {}) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw Object.assign(new Error("No camera access"), { name: "NotFoundError" });
    }
    const attempts = [
      {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: VIDEO_MAX_FPS, max: VIDEO_MAX_FPS },
        ...extra,
      },
      { width: { ideal: 640 }, height: { ideal: 480 }, ...extra },
      Object.keys(extra).length ? extra : true,
    ];
    let lastErr;
    for (const video of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video });
        const track = stream.getVideoTracks()[0];
        if (!track) continue;
        return track;
      } catch (err) {
        lastErr = err;
        const name = err?.name || "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "NotFoundError") {
          break;
        }
      }
    }
    throw lastErr || new Error("Camera could not start");
  }

  /**
   * Microphone, plus the camera on a video call. A camera that will not start
   * does not stop the call: it goes ahead voice-first and the camera can be
   * tried again from the call screen.
   */
  async function acquireCallMedia(video) {
    const stream = await acquireMicrophone();
    if (!video) {
      state.cameraOn = false;
      return stream;
    }
    if (stream.getVideoTracks().some((t) => t.readyState === "live")) {
      state.cameraOn = true;
      return stream;
    }
    try {
      stream.addTrack(await getCamera({ facingMode: "user" }));
      state.cameraOn = true;
    } catch (err) {
      console.warn("camera failed", err);
      state.cameraOn = false;
      showToast(`${cameraErrorMessage(err)}. The call continues with voice.`, "warn");
    }
    return stream;
  }

  function localVideoTrack() {
    return state.localStream?.getVideoTracks().find((t) => t.readyState === "live") || null;
  }

  /** The sender for one kind, found by transceiver so an empty video sender is never mistaken for audio. */
  function senderFor(kind) {
    return (
      state.pc?.getTransceivers().find((t) => t.receiver.track?.kind === kind)?.sender || null
    );
  }

  /**
   * Voice first, then picture, in one stream. The video slot is always
   * offered (even without a camera) so the camera can join later without
   * renegotiating.
   */
  function addVideoCallTracks(pc, stream) {
    const streams = [stream];
    const audioTrack = stream.getAudioTracks()[0];
    pc.addTransceiver(audioTrack || "audio", { direction: "sendrecv", streams });

    const videoTrack = localVideoTrack();
    const encoding = { maxBitrate: VIDEO_MAX_BITRATE, maxFramerate: VIDEO_MAX_FPS };
    let tx;
    try {
      // Two temporal layers: every other frame is one nothing else depends
      // on, so losing its packets costs one frame, not a freeze until the
      // next keyframe.
      tx = pc.addTransceiver(videoTrack || "video", {
        direction: "sendrecv",
        streams,
        sendEncodings: [{ ...encoding, scalabilityMode: "L1T2" }],
      });
    } catch {
      tx = pc.addTransceiver(videoTrack || "video", {
        direction: "sendrecv",
        streams,
        sendEncodings: [encoding],
      });
    }

    // The server forwards VP8 as is: offer it first.
    try {
      const caps = RTCRtpReceiver.getCapabilities?.("video");
      if (caps && tx.setCodecPreferences) {
        const vp8 = caps.codecs.filter((c) => /vp8/i.test(c.mimeType));
        const rest = caps.codecs.filter((c) => !/vp8/i.test(c.mimeType));
        if (vp8.length) tx.setCodecPreferences([...vp8, ...rest]);
      }
    } catch (err) {
      console.warn("setCodecPreferences failed", err);
    }
  }

  /**
   * When the link is tight, give up a little sharpness and a little frame
   * rate together ("balanced") rather than turning faces into blocks. Voice
   * goes first on the wire so it never breaks up for video.
   */
  async function tuneSenders(pc) {
    if (state.media !== "video" || pc !== state.pc) return;
    const audio = senderFor("audio");
    const video = senderFor("video");
    try {
      if (audio) {
        const params = audio.getParameters();
        if (params.encodings?.length) {
          params.encodings[0].priority = "high";
          params.encodings[0].networkPriority = "high";
          await audio.setParameters(params);
        }
      }
    } catch (err) {
      console.warn("audio priority not set", err);
    }
    if (video) await applyVideoSettings();
  }

  function attachRemoteVideo(track) {
    state.remoteVideoLive = false;
    els.remoteVideo.muted = true; // voice plays through remoteAudio
    els.remoteVideo.srcObject = new MediaStream([track]);
    void els.remoteVideo.play().catch(() => undefined);
    // `mute` here means no frames are arriving (weak connection), not a muted mic.
    track.addEventListener("mute", () => {
      state.remoteVideoLive = false;
      updateRemoteVideoView();
    });
    track.addEventListener("unmute", updateRemoteVideoView);
    updateRemoteVideoView();
  }

  for (const evt of ["loadeddata", "playing", "resize"]) {
    els.remoteVideo.addEventListener(evt, () => {
      if (els.remoteVideo.videoWidth > 0) {
        state.remoteVideoLive = true;
        updateRemoteVideoView();
      }
    });
  }

  /** Picture when there is one; otherwise their avatar and a plain note why. */
  function updateRemoteVideoView() {
    if (state.media !== "video") return;
    const track = els.remoteVideo.srcObject?.getVideoTracks?.()[0];
    const flowing = state.remoteVideoLive && track && !track.muted;
    const peer = state.peerId || "They";
    let note = "";
    if (!state.remoteCameraOn) note = `${peer} turned their camera off`;
    else if (netMon.peer?.videoPaused) note = `${peer}'s internet is slow: video paused`;
    else if (!track) note = "Connecting video\u2026";
    else if (!state.remoteVideoLive) note = "Waiting for video\u2026";
    else if (track.muted) note = "Video paused: weak connection";
    const showPicture = state.remoteCameraOn && flowing;
    els.inCallPanel.classList.toggle("remote-video-on", Boolean(showPicture));
    // While there is no picture, the label line says why.
    els.inCallLabel.textContent = (!showPicture && note) || "In call";
  }

  function paintLocalPreview() {
    const track = localVideoTrack();
    const on = Boolean(track && state.cameraOn);
    const wasHidden = els.localVideo.hidden;
    els.localVideo.hidden = !on;
    if (on && wasHidden) requestAnimationFrame(applySelfViewPos);
    if (on) {
      if (els.localVideo.srcObject?.getVideoTracks?.()[0] !== track) {
        els.localVideo.srcObject = new MediaStream([track]);
      }
      // Mirror the front camera only, like a mirror; the back camera shows the world as is.
      const facing = track.getSettings?.().facingMode;
      els.localVideo.classList.toggle("mirrored", facing !== "environment");
      void els.localVideo.play().catch(() => undefined);
    }
    els.cameraBtn.setAttribute("aria-pressed", on ? "false" : "true");
    els.cameraBtn.textContent = on ? "Cam" : "Cam off";
    els.cameraBtn.title = on ? "Turn camera off" : "Turn camera on";
  }

  async function updateFlipButton() {
    let cameras = 0;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      cameras = devices.filter((d) => d.kind === "videoinput").length;
    } catch {
      /* unknown: keep it hidden */
    }
    els.flipBtn.hidden = state.media !== "video" || cameras < 2;
  }

  // ----- Self view: drag it anywhere on the call screen -----

  const SELF_VIEW_KEY = "vaaniSelfViewPos";
  const SELF_VIEW_MARGIN = 8;

  /** Where the user left it: 0..1 across and down the room it can move in (null: default corner). */
  let selfViewPos = (() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SELF_VIEW_KEY) || "null");
      return saved && Number.isFinite(saved.x) && Number.isFinite(saved.y) ? saved : null;
    } catch {
      return null;
    }
  })();

  /** How far the self view can move (px), inside the call screen with a small margin. */
  function selfViewRoom() {
    const panel = els.inCallPanel.getBoundingClientRect();
    const view = els.localVideo.getBoundingClientRect();
    return {
      panel,
      w: Math.max(0, panel.width - view.width - SELF_VIEW_MARGIN * 2),
      h: Math.max(0, panel.height - view.height - SELF_VIEW_MARGIN * 2),
    };
  }

  function placeSelfView(left, top) {
    const room = selfViewRoom();
    const x = Math.min(Math.max(left - SELF_VIEW_MARGIN, 0), room.w);
    const y = Math.min(Math.max(top - SELF_VIEW_MARGIN, 0), room.h);
    els.localVideo.classList.add("placed");
    els.localVideo.style.left = `${x + SELF_VIEW_MARGIN}px`;
    els.localVideo.style.top = `${y + SELF_VIEW_MARGIN}px`;
    return { x: room.w ? x / room.w : 0, y: room.h ? y / room.h : 0 };
  }

  /** Puts the self view where it was left: same share of the screen after a resize or rotation. */
  function applySelfViewPos() {
    if (els.localVideo.hidden || !selfViewPos) return;
    const room = selfViewRoom();
    placeSelfView(
      SELF_VIEW_MARGIN + selfViewPos.x * room.w,
      SELF_VIEW_MARGIN + selfViewPos.y * room.h,
    );
  }

  function saveSelfViewPos(pos) {
    selfViewPos = pos;
    try {
      localStorage.setItem(SELF_VIEW_KEY, JSON.stringify(pos));
    } catch {
      /* storage blocked: kept for this visit */
    }
  }

  const selfDrag = { id: null, dx: 0, dy: 0 };

  els.localVideo.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    const view = els.localVideo.getBoundingClientRect();
    selfDrag.id = event.pointerId;
    selfDrag.dx = event.clientX - view.left;
    selfDrag.dy = event.clientY - view.top;
    els.localVideo.setPointerCapture(event.pointerId);
    els.localVideo.classList.add("dragging");
  });

  els.localVideo.addEventListener("pointermove", (event) => {
    if (event.pointerId !== selfDrag.id) return;
    const panel = els.inCallPanel.getBoundingClientRect();
    placeSelfView(
      event.clientX - panel.left - selfDrag.dx,
      event.clientY - panel.top - selfDrag.dy,
    );
  });

  function endSelfDrag(event) {
    if (event.pointerId !== selfDrag.id) return;
    selfDrag.id = null;
    els.localVideo.classList.remove("dragging");
    if (els.localVideo.classList.contains("placed")) {
      const panel = els.inCallPanel.getBoundingClientRect();
      const view = els.localVideo.getBoundingClientRect();
      saveSelfViewPos(placeSelfView(view.left - panel.left, view.top - panel.top));
    }
  }

  els.localVideo.addEventListener("pointerup", endSelfDrag);
  els.localVideo.addEventListener("pointercancel", endSelfDrag);

  // Arrow keys move it too (Shift: bigger steps); Home puts it back in its corner.
  els.localVideo.addEventListener("keydown", (event) => {
    if (event.key === "Home") {
      event.preventDefault();
      selfViewPos = null;
      try {
        localStorage.removeItem(SELF_VIEW_KEY);
      } catch {
        /* ignore */
      }
      els.localVideo.classList.remove("placed");
      els.localVideo.style.left = "";
      els.localVideo.style.top = "";
      return;
    }
    const step = event.shiftKey ? 0.25 : 0.05;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const room = selfViewRoom();
    const view = els.localVideo.getBoundingClientRect();
    const now = {
      x: room.w ? (view.left - room.panel.left - SELF_VIEW_MARGIN) / room.w : 0,
      y: room.h ? (view.top - room.panel.top - SELF_VIEW_MARGIN) / room.h : 0,
    };
    const next = {
      x: Math.min(1, Math.max(0, now.x + move[0])),
      y: Math.min(1, Math.max(0, now.y + move[1])),
    };
    saveSelfViewPos(next);
    applySelfViewPos();
  });

  window.addEventListener("resize", applySelfViewPos);

  function showVideoStage() {
    state.remoteCameraOn = true;
    els.inCallPanel.classList.add("video-mode");
    els.videoStage.hidden = false;
    els.cameraBtn.hidden = false;
    paintLocalPreview();
    requestAnimationFrame(applySelfViewPos); // once it has a size
    updateRemoteVideoView();
    void updateFlipButton();
  }

  function hideVideoStage() {
    els.inCallPanel.classList.remove("video-mode", "remote-video-on");
    els.videoStage.hidden = true;
    els.cameraBtn.hidden = true;
    els.flipBtn.hidden = true;
    els.remoteVideo.srcObject = null;
    els.localVideo.srcObject = null;
    els.localVideo.hidden = true;
    els.inCallLabel.textContent = "In call";
    state.remoteCameraOn = true;
    state.remoteVideoLive = false;
  }

  /**
   * Camera off sends black frames (and the browser can switch the camera
   * light off); the other side is told, so it shows a name, not a black box.
   */
  async function setCamera(on) {
    if (state.media !== "video" || !state.callId) return;
    let track = localVideoTrack();
    if (on && !track) {
      els.cameraBtn.disabled = true;
      try {
        track = await getCamera({ facingMode: "user" });
        if (!state.callId) {
          track.stop();
          return;
        }
        state.localStream?.addTrack(track);
        await senderFor("video")?.replaceTrack(track);
        void applyVideoSettings(); // size step depends on this camera's resolution
        void updateFlipButton();
      } catch (err) {
        showToast(cameraErrorMessage(err), "bad");
        return;
      } finally {
        els.cameraBtn.disabled = false;
      }
    }
    if (track) track.enabled = on;
    state.cameraOn = on && Boolean(track);
    paintLocalPreview();
    socket.emit("call:camera", { callId: state.callId, on: state.cameraOn });
  }

  /** Next camera (front/back on phones). Old one stops first: many phones cannot open two. */
  async function flipCamera() {
    const current = localVideoTrack();
    if (!current || !state.callId) return;
    els.flipBtn.disabled = true;
    try {
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === "videoinput" && d.deviceId,
      );
      const currentId = current.getSettings?.().deviceId;
      const at = devices.findIndex((d) => d.deviceId === currentId);
      const next = devices[(at + 1) % devices.length];
      const facing = current.getSettings?.().facingMode;
      const want = next
        ? { deviceId: { exact: next.deviceId } }
        : { facingMode: facing === "environment" ? "user" : "environment" };

      current.stop();
      let track;
      try {
        track = await getCamera(want);
      } catch (err) {
        // Put the old camera back rather than leave them unseen.
        track = await getCamera(currentId ? { deviceId: { exact: currentId } } : {});
        showToast(cameraErrorMessage(err), "warn");
      }
      if (!state.callId) {
        track.stop();
        return;
      }
      track.enabled = state.cameraOn;
      state.localStream?.removeTrack(current);
      state.localStream?.addTrack(track);
      await senderFor("video")?.replaceTrack(track);
      void applyVideoSettings(); // size step depends on this camera's resolution
      paintLocalPreview();
    } catch (err) {
      console.warn("flip camera failed", err);
      showToast(cameraErrorMessage(err), "bad");
    } finally {
      els.flipBtn.disabled = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Internet: a check before video calls, and a watch during every call
  // ---------------------------------------------------------------------------

  /**
   * What a video call needs, both ways, measured against the Vaani server
   * (all call media goes through it). Below the minimum the picture would
   * freeze and drag the voice down with it, so the call is offered as voice.
   */
  const NET_NEED = {
    /** Enough for the lightest step (240p, 15 fps); below it, voice only */
    videoMinKbps: 150,
    videoGoodKbps: 1200,
    videoMaxRttMs: 1000,
    voiceMaxRttMs: 1500,
  };
  const NET_CHECK_TTL_MS = 45_000;
  const LEVELS = ["good", "fair", "poor", "bad"];
  const levelRank = (level) => Math.max(0, LEVELS.indexOf(level));
  const worstLevel = (...levels) => LEVELS[Math.max(...levels.map(levelRank))];

  let lastNetCheck = null;

  function formatKbps(kbps) {
    if (!Number.isFinite(kbps)) return "unknown";
    if (kbps >= 1000) return `${(kbps / 1000).toFixed(kbps >= 10_000 ? 0 : 1)} Mbps`;
    return `${Math.round(kbps)} kbps`;
  }

  /** Round trip to the server over the call's own socket, in ms (null: no answer). */
  function socketPing(timeoutMs = 3000) {
    return new Promise((resolve) => {
      if (!socket.connected) {
        resolve(null);
        return;
      }
      const t0 = performance.now();
      const timer = setTimeout(() => resolve(null), timeoutMs);
      socket.emit("net:ping", () => {
        clearTimeout(timer);
        resolve(performance.now() - t0);
      });
    });
  }

  async function measureRtt() {
    const samples = [];
    for (let i = 0; i < 3; i += 1) {
      const ms = await socketPing();
      if (ms == null) return null;
      samples.push(ms);
    }
    samples.sort((a, b) => a - b);
    return samples[1];
  }

  /** Download speed in kbps, timed from the first byte so latency does not count. */
  async function measureDown(bytes, timeboxMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeboxMs);
    let first = 0;
    let firstLen = 0;
    let got = 0;
    try {
      const res = await fetch(`/api/net/down?bytes=${bytes}&t=${Date.now()}`, {
        cache: "no-store",
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!first) {
          first = performance.now();
          firstLen = value.length;
        }
        got += value.length;
      }
    } catch (err) {
      if (err?.name !== "AbortError") throw err;
    } finally {
      clearTimeout(timer);
    }
    if (!first) return 0;
    const ms = Math.max(1, performance.now() - first);
    const counted = got - firstLen;
    // Arrived in one piece: faster than this test can tell.
    if (counted <= 0) return NET_NEED.videoGoodKbps * 10;
    return (counted * 8) / ms; // bits per ms = kbps
  }

  /**
   * Upload speed in kbps. A small upload first: if even that does not finish
   * in time, the line is slower than `bytes / time` and that bound is what
   * is reported (a big upload cut short would only say "slower than a speed
   * video would accept"). If it is quick, a bigger one measures it properly.
   */
  async function measureUploadSpeed(rttMs) {
    const small = await measureUp(40 * 1024, 2500, rttMs);
    if (!small.done || small.ms > 800) return small.kbps;
    return (await measureUp(192 * 1024, 4000, rttMs)).kbps;
  }

  /** One upload: kbps (time to send minus one round trip), and whether it finished. */
  async function measureUp(bytes, timeboxMs, rttMs) {
    const body = new Uint8Array(bytes);
    for (let i = 0; i < bytes; i += 65536) {
      crypto.getRandomValues(body.subarray(i, Math.min(bytes, i + 65536)));
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeboxMs);
    const t0 = performance.now();
    try {
      const res = await fetch("/api/net/up", {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body,
        cache: "no-store",
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await res.json();
    } catch (err) {
      if (err?.name !== "AbortError") throw err;
      // Not all of it went in the time allowed: slower than this.
      return { done: false, ms: timeboxMs, kbps: ((bytes * 8) / timeboxMs) * 0.8 };
    } finally {
      clearTimeout(timer);
    }
    const ms = Math.max(1, performance.now() - t0 - (rttMs || 0));
    return { done: true, ms, kbps: (bytes * 8) / ms };
  }

  /**
   * Can this connection carry the call? Video: a short download and upload
   * test (a few seconds at most). Voice: only that the server answers in time.
   */
  async function checkNetwork(video) {
    // Reuse a recent good result; a bad one is tested again (the line may have recovered).
    if (
      lastNetCheck &&
      lastNetCheck.video === video &&
      lastNetCheck.result.ok &&
      Date.now() - lastNetCheck.at < NET_CHECK_TTL_MS
    ) {
      return lastNetCheck.result;
    }
    const result = {
      ok: false,
      level: "bad",
      reason: "",
      rttMs: null,
      downKbps: NaN,
      upKbps: NaN,
    };
    if (navigator.onLine === false) {
      result.reason = "offline";
      return result;
    }
    result.rttMs = await measureRtt();
    if (result.rttMs == null) {
      result.reason = "unreachable";
      return result;
    }
    if (!video) {
      result.ok = result.rttMs <= NET_NEED.voiceMaxRttMs;
      result.level = result.ok ? (result.rttMs > 500 ? "poor" : "good") : "bad";
      result.reason = result.ok ? "" : "latency";
      lastNetCheck = { at: Date.now(), video, result };
      return result;
    }
    try {
      result.downKbps = await measureDown(320 * 1024, 2500);
      result.upKbps = await measureUploadSpeed(result.rttMs);
    } catch (err) {
      console.warn("speed test failed", err);
      result.reason = "unreachable";
      return result;
    }
    const slowest = Math.min(result.downKbps, result.upKbps);
    if (result.rttMs > NET_NEED.videoMaxRttMs) {
      result.reason = "latency";
    } else if (slowest < NET_NEED.videoMinKbps) {
      result.reason = result.upKbps < result.downKbps ? "upload" : "download";
    } else {
      result.ok = true;
    }
    result.level = !result.ok
      ? "bad"
      : slowest >= NET_NEED.videoGoodKbps && result.rttMs <= 300
        ? "good"
        : "fair";
    lastNetCheck = { at: Date.now(), video, result };
    return result;
  }

  function netProblemText(net) {
    const need = `A video call needs at least ${formatKbps(NET_NEED.videoMinKbps)} each way; a voice call needs much less.`;
    switch (net.reason) {
      case "offline":
        return "You're offline. Connect to Wi-Fi or mobile data and try again.";
      case "unreachable":
        return "Vaani can't be reached right now. Check your internet and try again.";
      case "latency":
        return `Your internet is responding too slowly (${Math.round(net.rttMs)} ms). Video would freeze, but a voice call can still work.`;
      case "upload":
        return `Your upload speed is only ${formatKbps(net.upKbps)}. ${need}`;
      case "download":
        return `Your download speed is only ${formatKbps(net.downKbps)}. ${need}`;
      default:
        return "Your internet can't carry a video call right now.";
    }
  }

  let netSheetVoice = null;

  /** Says why video can't start, with the numbers, and offers voice instead when voice can work. */
  function showNetSheet(net, onVoice) {
    const blocked = net.reason === "offline" || net.reason === "unreachable";
    els.netSheetTitle.textContent = blocked
      ? "No internet connection"
      : "Your internet is too slow for video";
    els.netSheetText.textContent = netProblemText(net);
    els.netSheetStats.innerHTML = "";
    if (!blocked) {
      const rows = [
        ["Download", formatKbps(net.downKbps)],
        ["Upload", formatKbps(net.upKbps)],
        ["Response time", net.rttMs == null ? "unknown" : `${Math.round(net.rttMs)} ms`],
        ["Video needs", `${formatKbps(NET_NEED.videoMinKbps)} each way`],
      ];
      for (const [k, v] of rows) {
        els.netSheetStats.append(el("dt", "", k), el("dd", "", v));
      }
    }
    els.netSheetStats.hidden = blocked;
    els.netSheetVoice.hidden = blocked || !onVoice;
    netSheetVoice = onVoice;
    hideToast();
    els.netSheet.hidden = false;
    (els.netSheetVoice.hidden ? els.netSheetCancel : els.netSheetVoice).focus();
  }

  function hideNetSheet() {
    els.netSheet.hidden = true;
    netSheetVoice = null;
  }

  /** Closing without calling: let go of the microphone too. */
  function cancelNetSheet() {
    hideNetSheet();
    if (!state.callId) stopLocalStream();
  }

  els.netSheetCancel.addEventListener("click", cancelNetSheet);
  els.netSheet.addEventListener("click", (event) => {
    if (event.target === els.netSheet) cancelNetSheet();
  });
  els.netSheetVoice.addEventListener("click", () => {
    const go = netSheetVoice;
    hideNetSheet();
    go?.();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !els.netSheet.hidden) cancelNetSheet();
  });

  /** Stops the camera: the call goes ahead as voice. */
  function dropCamera() {
    for (const t of state.localStream?.getVideoTracks() || []) {
      t.stop();
      state.localStream.removeTrack(t);
    }
    state.cameraOn = false;
  }

  /** Adds `params` to the a=fmtp line of every `codec` payload type in the `kind` section. */
  function addFmtp(sdp, kind, codec, params) {
    const lines = sdp.split("\r\n");
    const pts = new Set();
    let section = "";
    for (const line of lines) {
      if (line.startsWith("m=")) section = line.slice(2, line.indexOf(" "));
      const m = section === kind && /^a=rtpmap:(\d+) ([^/]+)\//.exec(line);
      if (m && m[2].toLowerCase() === codec) pts.add(m[1]);
    }
    if (!pts.size) return sdp;
    const keys = Object.keys(params);
    const merge = (existing) => {
      const kept = existing
        .split(";")
        .filter((kv) => kv && !keys.includes(kv.split("=")[0].trim()));
      return [...kept, ...keys.map((k) => `${k}=${params[k]}`)].join(";");
    };
    const out = [];
    for (const line of lines) {
      const f = /^a=fmtp:(\d+) (.*)$/.exec(line);
      if (f && pts.has(f[1])) {
        out.push(`a=fmtp:${f[1]} ${merge(f[2])}`);
        continue;
      }
      out.push(line);
      const r = /^a=rtpmap:(\d+) /.exec(line);
      if (r && pts.has(r[1]) && !sdp.includes(`a=fmtp:${r[1]} `)) {
        out.push(`a=fmtp:${r[1]} ${merge("")}`);
      }
    }
    return out.join("\r\n");
  }

  /**
   * The server's answer carries no codec parameters (werift leaves them
   * out), so add the ones that make weak lines bearable:
   * - Opus in-band error correction: a lost voice packet is rebuilt from
   *   the next one instead of a click or gap.
   * - Where Chrome starts video: from the speed just measured, instead of
   *   300 kbps and a slow climb (a soft picture for half a minute).
   */
  function mungeAnswer(sdp) {
    let out = addFmtp(sdp, "audio", "opus", { minptime: 10, useinbandfec: 1 });
    if (state.media === "video") {
      const tier = VIDEO_TIERS[netMon.tierIdx] || VIDEO_TIERS[1];
      const up = lastNetCheck?.result?.upKbps;
      const start = Math.round(
        Math.min(tier.maxBps / 1000, Number.isFinite(up) ? Math.max(150, up * 0.7) : 800),
      );
      out = addFmtp(out, "video", "vp8", { "x-google-start-bitrate": start });
    }
    return out;
  }

  // ----- During the call -----

  function freshNetMon() {
    return {
      timer: 0,
      prev: new Map(),
      prevAt: 0,
      history: [],
      rtts: [],
      level: "good",
      weak: null,
      /** Latest report from the other side */
      peer: null,
      peerBadReports: 0,
      /** Bitrate cap inside the current step, cut at once when the other side loses packets */
      sendCap: Infinity,
      /** Current video quality step (index into VIDEO_TIERS) */
      tierIdx: tierForKbps(lastNetCheck?.result?.upKbps),
      troubleCount: 0,
      cleanSince: 0,
      stepUpWaitMs: 15_000,
      lastStepUpAt: 0,
      /** Receive buffer target (ms) while the line is lossy; null: browser default */
      jbTarget: null,
      jbCleanSince: 0,
      /** setParameters calls in order, so none works from stale parameters */
      applying: Promise.resolve(),
      /** Video stopped to keep voice clear: "up" (our line) or "peer" (theirs) */
      paused: null,
      badSamples: 0,
      goodSince: 0,
      resumeAfterMs: 10_000,
      iceState: "",
      startedAt: Date.now(),
      /** A message that stays a few seconds, e.g. why a video call became voice */
      notice: null,
    };
  }

  const netMon = freshNetMon();

  /** The bandwidth estimate needs a few seconds to settle before it means anything. */
  const ESTIMATE_SETTLE_MS = 10_000;

  function startNetMonitor() {
    clearInterval(netMon.timer);
    Object.assign(netMon, freshNetMon());
    netMon.timer = setInterval(() => void sampleNetwork(), 2000);
    els.netIndicator.hidden = false;
    renderNetwork();
  }

  function stopNetMonitor() {
    clearInterval(netMon.timer);
    Object.assign(netMon, freshNetMon());
    els.netIndicator.hidden = true;
    els.netWarning.hidden = true;
  }

  function lossLevel(loss) {
    if (loss > 0.15) return "bad";
    if (loss > 0.06) return "poor";
    if (loss > 0.02) return "fair";
    return "good";
  }

  function rttLevel(ms) {
    if (!Number.isFinite(ms)) return "good";
    if (ms > 1000) return "bad";
    if (ms > 500) return "poor";
    if (ms > 300) return "fair";
    return "good";
  }

  /** Every 2 s: how well media leaves and arrives, judged as a person would hear and see it. */
  async function sampleNetwork() {
    const pc = state.pc;
    if (!pc || !state.callId) return;
    let report;
    try {
      report = await pc.getStats();
    } catch {
      return;
    }
    if (pc !== state.pc) return;

    const video = state.media === "video";
    const now = performance.now();
    const dt = netMon.prevAt ? now - netMon.prevAt : 0;
    let rttMs = NaN;
    let availOut = NaN;
    let upLoss = 0;
    let limited = "";
    const inbound = { lost: 0, got: 0, bytes: 0, fps: NaN };
    const pairs = [];
    let selectedPairId = "";
    const watched = video ? "video" : "audio";

    report.forEach((r) => {
      if (r.type === "transport" && r.selectedCandidatePairId) {
        selectedPairId = r.selectedCandidatePairId;
      }
      if (r.type === "candidate-pair") pairs.push(r);
      if (r.type === "remote-inbound-rtp" && Number.isFinite(r.fractionLost)) {
        upLoss = Math.max(upLoss, r.fractionLost);
      }
      if (r.type === "outbound-rtp" && r.kind === "video") {
        limited = r.qualityLimitationReason || "";
      }
      if (r.type === "inbound-rtp" && r.kind === watched) {
        const prev = netMon.prev.get(r.id);
        if (prev && dt) {
          inbound.lost += Math.max(0, (r.packetsLost || 0) - prev.packetsLost);
          inbound.got += Math.max(0, (r.packetsReceived || 0) - prev.packetsReceived);
          inbound.bytes += Math.max(0, (r.bytesReceived || 0) - prev.bytesReceived);
        }
        if (Number.isFinite(r.framesPerSecond)) inbound.fps = r.framesPerSecond;
        netMon.prev.set(r.id, {
          packetsLost: r.packetsLost || 0,
          packetsReceived: r.packetsReceived || 0,
          bytesReceived: r.bytesReceived || 0,
        });
      }
    });
    const pair =
      pairs.find((p) => p.id === selectedPairId) ||
      pairs.find((p) => p.nominated && p.state === "succeeded");
    if (pair) {
      if (Number.isFinite(pair.currentRoundTripTime)) rttMs = pair.currentRoundTripTime * 1000;
      if (Number.isFinite(pair.availableOutgoingBitrate)) availOut = pair.availableOutgoingBitrate;
    }
    netMon.prevAt = now;
    if (!dt) return; // first sample: nothing to compare with yet

    const total = inbound.lost + inbound.got;
    const downLoss = total >= 20 ? inbound.lost / total : 0;
    const recvKbps = (inbound.bytes * 8) / dt;

    // Outgoing: loss the server reports back, and (while the camera sends)
    // the browser's own estimate of what the uplink can take.
    let upLevel = lossLevel(upLoss);
    // Only when the encoder is actually held back by it, and not while the
    // estimate is still climbing at the start of the call.
    const sendingVideo = video && state.cameraOn && !netMon.paused && localVideoTrack();
    const settled = Date.now() - netMon.startedAt >= ESTIMATE_SETTLE_MS;
    if (sendingVideo && settled && limited === "bandwidth" && Number.isFinite(availOut)) {
      const est = availOut / 1000;
      const byEstimate =
        est < 150 ? "bad" : est < NET_NEED.videoMinKbps ? "poor" : est < 600 ? "fair" : "good";
      upLevel = worstLevel(upLevel, byEstimate);
    }
    const downLevel = lossLevel(downLoss);
    // Median of the last three: one slow reply is not a slow connection.
    if (Number.isFinite(rttMs)) netMon.rtts = [...netMon.rtts.slice(-2), rttMs];
    const rtts = [...netMon.rtts].sort((a, b) => a - b);
    const delayLevel = rttLevel(rtts[Math.floor(rtts.length / 2)]);
    const sample = worstLevel(upLevel, downLevel, delayLevel);

    // Weak only after two weak samples in a row (4 s); better at the first good one.
    netMon.history = [...netMon.history.slice(-1), sample];
    netMon.level =
      netMon.history.length < 2 ? "good" : LEVELS[Math.min(...netMon.history.map(levelRank))];
    const upWeak = levelRank(upLevel) >= 2;
    const downWeak = levelRank(downLevel) >= 2;
    netMon.weak =
      levelRank(netMon.level) < 2
        ? null
        : upWeak && downWeak
          ? "both"
          : upWeak
            ? "up"
            : downWeak
              ? "down"
              : "both"; // slow responses: both ways suffer

    tuneReceivers(pc, downLoss, rtts[Math.floor(rtts.length / 2)]);
    if (video) manageQuality({ upLevel, delayLevel, upLoss, availOut });

    socket.emit("call:network", {
      callId: state.callId,
      level: netMon.level,
      weak: netMon.weak,
      recvKbps: Math.round(recvKbps),
      loss: Number(downLoss.toFixed(3)),
      fps: Number.isFinite(inbound.fps) ? inbound.fps : undefined,
      videoPaused: Boolean(netMon.paused),
    });
    renderNetwork();
  }

  /**
   * Writes the current step (size, frame rate, bitrate) and pause state to
   * the video sender. Calls run one after another.
   */
  function applyVideoSettings() {
    netMon.applying = netMon.applying.then(async () => {
      const sender = senderFor("video");
      if (!sender || state.media !== "video") return;
      const tier = VIDEO_TIERS[netMon.tierIdx];
      const settings = sender.track?.getSettings?.() || {};
      const shortSide = Math.min(settings.width || 1280, settings.height || 720);
      const params = sender.getParameters();
      if (!params.encodings?.length) return;
      const enc = params.encodings[0];
      enc.active = !netMon.paused;
      enc.maxBitrate = Math.round(
        Math.max(VIDEO_MIN_BITRATE, Math.min(tier.maxBps, netMon.sendCap)),
      );
      enc.maxFramerate = tier.fps;
      enc.scaleResolutionDownBy = Math.max(1, shortSide / tier.height);
      params.degradationPreference = "balanced";
      try {
        await sender.setParameters(params);
      } catch (err) {
        console.warn("video settings not applied", err);
      }
    });
    return netMon.applying;
  }

  function setTier(idx, why) {
    const next = Math.min(LOWEST_TIER, Math.max(0, idx));
    if (next === netMon.tierIdx) return;
    const down = next > netMon.tierIdx;
    if (down && Date.now() - netMon.lastStepUpAt < 20_000) {
      // The step up did not hold: wait longer before trying again.
      netMon.stepUpWaitMs = Math.min(netMon.stepUpWaitMs * 2, 60_000);
    }
    if (!down) netMon.lastStepUpAt = Date.now();
    netMon.tierIdx = next;
    netMon.sendCap = Infinity;
    netMon.troubleCount = 0;
    netMon.cleanSince = 0;
    if (down) {
      const peer = state.peerId || "The other person";
      netMon.notice = {
        text:
          why === "peer"
            ? `${peer}'s internet is slow, so your video is sent in lower quality to stay smooth.`
            : "Your internet is slow, so video switched to lower quality to stay smooth.",
        until: Date.now() + 6000,
      };
    }
    void applyVideoSettings();
    renderNetwork();
  }

  /**
   * Every sample: trouble on either side for 4 s steps the picture down (and
   * at the lowest step, pauses it so voice stays clear); a clean stretch
   * steps it back up.
   */
  function manageQuality({ upLevel, delayLevel, upLoss, availOut }) {
    if (!state.cameraOn || !localVideoTrack()) return;
    const peer = netMon.peer && Date.now() - netMon.peer.at < 7000 ? netMon.peer : null;
    const peerLoss = Number(peer?.loss) || 0;
    const peerTrouble = peerLoss > 0.04;
    const ourTrouble = upLoss > 0.04 || levelRank(upLevel) >= 2 || delayLevel === "bad";

    if (netMon.paused) {
      manageResume(upLevel, delayLevel);
      return;
    }

    if (ourTrouble || peerTrouble) {
      netMon.cleanSince = 0;
      netMon.troubleCount += 1;
      if (netMon.troubleCount < 2) return;
      if (netMon.tierIdx < LOWEST_TIER) {
        setTier(netMon.tierIdx + 1, ourTrouble ? "up" : "peer");
        return;
      }
      // Already at the lowest step and still losing: stop the picture.
      const ourBad = upLevel === "bad" || delayLevel === "bad";
      const theirBad = peer?.level === "bad" || peerLoss > 0.15;
      if (netMon.troubleCount >= 3 && (ourBad || theirBad)) {
        void pauseVideo(ourBad ? "up" : "peer");
      }
      return;
    }

    netMon.troubleCount = 0;
    if (netMon.tierIdx === 0) return;
    const clean =
      upLoss < 0.01 &&
      peerLoss < 0.01 &&
      levelRank(delayLevel) <= 1 &&
      (!Number.isFinite(availOut) ||
        availOut >= VIDEO_TIERS[netMon.tierIdx - 1].needKbps * 1000 * 1.2);
    if (!clean) {
      netMon.cleanSince = 0;
      return;
    }
    netMon.cleanSince ||= Date.now();
    if (Date.now() - netMon.cleanSince >= netMon.stepUpWaitMs) setTier(netMon.tierIdx - 1, "");
  }

  /** Paused for our own line: back (at the lowest step) once it has been healthy a while. */
  function manageResume(upLevel, delayLevel) {
    if (netMon.paused !== "up") return;
    const healthy = levelRank(upLevel) <= 1 && levelRank(delayLevel) <= 1;
    if (!healthy) {
      netMon.goodSince = 0;
      return;
    }
    netMon.goodSince ||= Date.now();
    if (Date.now() - netMon.goodSince >= netMon.resumeAfterMs) void resumeVideo();
  }

  async function pauseVideo(reason) {
    if (netMon.paused || state.media !== "video") return;
    netMon.paused = reason;
    netMon.goodSince = 0;
    netMon.troubleCount = 0;
    await applyVideoSettings();
    renderNetwork();
  }

  async function resumeVideo({ manual = false } = {}) {
    if (!netMon.paused) return;
    const wasUp = netMon.paused === "up";
    netMon.paused = null;
    netMon.goodSince = 0;
    netMon.peerBadReports = 0;
    netMon.troubleCount = 0;
    netMon.cleanSince = 0;
    // Back at the lightest step; it climbs again once the line holds.
    netMon.tierIdx = LOWEST_TIER;
    netMon.sendCap = Infinity;
    if (wasUp && !manual) netMon.resumeAfterMs = Math.min(netMon.resumeAfterMs * 2, 120_000);
    await applyVideoSettings();
    renderNetwork();
  }

  /**
   * Heavy loss on the other side: cut the bitrate at once (the step change
   * follows within seconds). Paused for them: resume once they report a
   * clean line for a while.
   */
  function adaptToPeer(r) {
    if (state.media !== "video" || !state.cameraOn || !localVideoTrack()) return;
    const loss = Number(r.loss) || 0;
    const kbps = Number(r.recvKbps) || 0;

    if (netMon.paused === "peer") {
      if (r.level === "good" || r.level === "fair") {
        netMon.goodSince ||= Date.now();
        if (Date.now() - netMon.goodSince >= 10_000) void resumeVideo();
      } else {
        netMon.goodSince = 0;
      }
      return;
    }
    if (netMon.paused) return;

    if (loss > 0.08 && kbps > 0) {
      const cap = Math.max(VIDEO_MIN_BITRATE, kbps * 1000 * 0.8);
      if (cap < netMon.sendCap * 0.95) {
        netMon.sendCap = cap;
        void applyVideoSettings();
      }
    }
  }

  /**
   * On a lossy line, play a little later so resent packets arrive in time
   * and are shown, instead of a freeze. Back to the browser's default once
   * the line has been clean for 20 s.
   */
  function tuneReceivers(pc, downLoss, rttMs) {
    const lossy = downLoss > 0.01 || (Number.isFinite(rttMs) && rttMs > 250);
    let target = netMon.jbTarget;
    if (lossy) {
      netMon.jbCleanSince = 0;
      const want = Math.round(Math.min(600, Math.max(200, (rttMs || 100) * 1.5 + 100)));
      target = Math.max(target || 0, want);
    } else if (target != null) {
      netMon.jbCleanSince ||= Date.now();
      if (Date.now() - netMon.jbCleanSince >= 20_000) target = null;
    }
    if (target === netMon.jbTarget) return;
    netMon.jbTarget = target;
    for (const receiver of pc.getReceivers()) {
      try {
        if ("jitterBufferTarget" in receiver) receiver.jitterBufferTarget = target;
        else if ("playoutDelayHint" in receiver) {
          receiver.playoutDelayHint = target == null ? null : target / 1000;
        }
      } catch {
        /* not supported here */
      }
    }
  }

  const LEVEL_TEXT = {
    good: "Good connection",
    fair: "Fair connection",
    poor: "Weak connection",
    bad: "Very weak connection",
  };

  /** Signal bars, and one plain sentence about whoever has the problem. */
  function renderNetwork() {
    if (els.inCallPanel.hidden || !state.callId) return;
    const video = state.media === "video";
    const peer = state.peerId || "The other person";
    const peerFresh = Boolean(netMon.peer) && Date.now() - netMon.peer.at < 7000;
    const peerLevel = peerFresh ? netMon.peer.level : "good";

    let level = netMon.level;
    let text = "";
    let action = "";
    if (navigator.onLine === false) {
      level = "bad";
      text = "You're offline. Reconnecting…";
    } else if (netMon.iceState === "disconnected") {
      level = "bad";
      text = "Connection lost. Reconnecting…";
    } else if (netMon.paused === "up") {
      text = "Your internet is too slow for video. Your video is paused so your voice stays clear.";
      action = "Try video";
    } else if (netMon.paused === "peer") {
      text = `${peer}'s internet is too slow for video, so your video is paused for them. Voice continues.`;
      action = "Try video";
    } else if (netMon.notice && Date.now() < netMon.notice.until) {
      text = netMon.notice.text;
    } else if (levelRank(netMon.level) >= 2 && (netMon.weak === "up" || netMon.weak === "both")) {
      text = video
        ? "Your internet is slow. Video is kept light so it stays smooth."
        : "Your internet is weak. Your voice may break up.";
    } else if (levelRank(netMon.level) >= 2 && netMon.weak === "down") {
      text = video
        ? `Your connection is unstable. ${peer}'s video may freeze.`
        : `Your connection is unstable. ${peer}'s voice may break up.`;
    } else if (peerFresh && netMon.peer.videoPaused && video) {
      text = `${peer}'s internet is slow, so their video is paused. Voice continues.`;
    } else if (levelRank(peerLevel) >= 2) {
      text = video
        ? `${peer}'s internet is weak. Their video may freeze or look blurry.`
        : `${peer}'s internet is weak. Their voice may break up.`;
    }

    els.netIndicator.dataset.level = level;
    const sendingVideo = video && state.cameraOn && !netMon.paused && localVideoTrack();
    els.netIndicatorText.textContent = sendingVideo
      ? `${LEVEL_TEXT[level]} \u00b7 ${VIDEO_TIERS[netMon.tierIdx].label}`
      : LEVEL_TEXT[level];
    els.netIndicator.title = peerFresh
      ? `You: ${LEVEL_TEXT[netMon.level].toLowerCase()} · ${peer}: ${LEVEL_TEXT[peerLevel].toLowerCase()}`
      : LEVEL_TEXT[level];
    els.netWarning.hidden = !text;
    els.netWarning.dataset.level = level;
    els.netWarningText.textContent = text;
    els.netWarningAction.hidden = !action;
    els.netWarningAction.textContent = action;
    if (video) updateRemoteVideoView();
  }

  els.netWarningAction.addEventListener("click", () => {
    void resumeVideo({ manual: true });
  });

  socket.on("call:network", (r) => {
    if (!isActiveCall(r?.callId)) return;
    netMon.peer = { ...r, at: Date.now() };
    adaptToPeer(r);
    renderNetwork();
  });

  window.addEventListener("offline", renderNetwork);
  window.addEventListener("online", () => {
    lastNetCheck = null;
    renderNetwork();
  });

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
      showMicHelp(err);
      return;
    }

    if (!isActiveCall(callId)) {
      stopLocalStream();
      return;
    }

    if (state.muted) {
      for (const track of stream.getAudioTracks()) track.enabled = false;
    }

    const pc = new RTCPeerConnection({
      iceServers: state.iceServers,
      bundlePolicy: "max-bundle",
    });
    state.pc = pc;
    state.remoteDescriptionSet = false;

    if (state.media === "video") {
      addVideoCallTracks(pc, stream);
    } else {
      for (const track of stream.getTracks()) {
        pc.addTrack(track, stream);
      }
    }

    pc.ontrack = (ev) => {
      if (ev.track.kind === "video") {
        attachRemoteVideo(ev.track);
        return;
      }
      // Voice always plays through the audio element; the video element
      // stays muted. Both tracks share one stream id, so the browser keeps
      // them in sync.
      els.remoteAudio.srcObject = new MediaStream([ev.track]);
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
        hangupAndReset("Connection lost: the internet was too weak to keep the call", "bad");
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc !== state.pc) return;
      const was = netMon.iceState;
      netMon.iceState = pc.iceConnectionState;
      if (was === "disconnected" && netMon.iceState === "connected") {
        showToast("Reconnected", "ok");
      }
      renderNetwork();
    };

    try {
      const offer = await pc.createOffer();
      if (!isActiveCall(callId) || state.pc !== pc) return;
      await pc.setLocalDescription(offer);
      socket.emit("webrtc:offer", {
        callId,
        sdp: offer.sdp,
      });
      setCallStatus(state.media === "video" ? "Connecting video…" : "Connecting audio…", "warn");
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
      await state.pc.setRemoteDescription({ type: "answer", sdp: mungeAnswer(sdp) });
      state.remoteDescriptionSet = true;
      await flushPendingIce(state.pc);
      void tuneSenders(state.pc);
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

  function showSignedIn({ userId, name, email, avatar, iceServers }) {
    state.userId = userId;
    state.name = name;
    state.email = email;
    state.avatar = avatar || null;
    state.iceServers = iceServers || [];
    els.selfId.textContent = name || userId;
    els.selfEmail.textContent = email || "";
    setAvatar(els.selfAvatar, name || userId, state.avatar);
    updateGreeting();
    fillProfile();
    resetPasswordForm();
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
    state.avatar = null;
    state.email = null;
    localStorage.removeItem(AUTH_TOKEN_KEY);
    els.recordingsList.innerHTML = "";
    state.historyCalls = null;
    if (token) socket.emit("user:logout");
    endLocalCall("");
    els.mainPanel.hidden = true;
    els.loginPanel.hidden = false;
    els.passwordInput.value = "";
    resetPasswordForm();
    setAuthMode("login");
  }

  // ---------------------------------------------------------------------------
  // Profile: theme + password
  // ---------------------------------------------------------------------------

  const THEME_MODE_KEY = "audioThemeMode";
  const ACCENT_KEY = "audioAccent";
  const THEME_MODES = ["system", "light", "dark"];
  const ACCENTS = ["teal", "blue", "violet", "rose", "amber", "green"];
  const prefersLight = window.matchMedia("(prefers-color-scheme: light)");

  function readStored(key, allowed, fallback) {
    try {
      const value = localStorage.getItem(key);
      return allowed.includes(value) ? value : fallback;
    } catch {
      return fallback;
    }
  }

  const theme = {
    mode: readStored(THEME_MODE_KEY, THEME_MODES, "system"),
    accent: readStored(ACCENT_KEY, ACCENTS, "teal"),
  };

  function applyTheme() {
    const root = document.documentElement;
    const light = theme.mode === "light" || (theme.mode === "system" && prefersLight.matches);
    root.dataset.theme = light ? "light" : "dark";
    if (theme.accent === "teal") delete root.dataset.accent;
    else root.dataset.accent = theme.accent;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.content = getComputedStyle(root).getPropertyValue("--surface").trim() || "#0c1218";
    }

    els.themeModeControl?.querySelectorAll("[data-mode]").forEach((btn) => {
      const on = btn.dataset.mode === theme.mode;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-checked", String(on));
      btn.tabIndex = on ? 0 : -1;
    });
    els.accentControl?.querySelectorAll("[data-accent]").forEach((btn) => {
      const on = btn.dataset.accent === theme.accent;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-checked", String(on));
      btn.tabIndex = on ? 0 : -1;
    });
  }

  function setTheme(patch) {
    Object.assign(theme, patch);
    try {
      localStorage.setItem(THEME_MODE_KEY, theme.mode);
      localStorage.setItem(ACCENT_KEY, theme.accent);
    } catch {
      /* storage blocked: the choice lasts for this visit only */
    }
    applyTheme();
  }

  /** Arrow keys move between options of a radiogroup, as for native radios. */
  function radioKeys(group, attr, onPick) {
    group?.addEventListener("keydown", (event) => {
      const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
      if (!keys.includes(event.key)) return;
      const items = [...group.querySelectorAll(`[${attr}]`)];
      const i = items.indexOf(document.activeElement);
      if (i < 0) return;
      event.preventDefault();
      const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
      const next = items[(i + step + items.length) % items.length];
      next.focus();
      onPick(next);
    });
  }

  els.themeModeControl?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-mode]");
    if (btn) setTheme({ mode: btn.dataset.mode });
  });
  els.accentControl?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-accent]");
    if (btn) setTheme({ accent: btn.dataset.accent });
  });
  radioKeys(els.themeModeControl, "data-mode", (btn) => setTheme({ mode: btn.dataset.mode }));
  radioKeys(els.accentControl, "data-accent", (btn) => setTheme({ accent: btn.dataset.accent }));
  prefersLight.addEventListener?.("change", () => {
    if (theme.mode === "system") applyTheme();
  });
  applyTheme();

  function fillProfile() {
    // Lets password managers tie the new password to this account.
    els.pwUsername.value = state.email || "";
    els.avatarStatus.hidden = true;
    setAvatarPickerOpen(false);
    paintAvatarChoice();
    void loadAvatarGroups();
  }

  /** Shows or hides the emoji picker under "Your picture". */
  function setAvatarPickerOpen(open) {
    const body = els.avatarPickerBody;
    body.classList.toggle("open", open);
    body.inert = !open; // closed: its buttons are skipped by Tab and screen readers
    els.avatarToggleBtn.setAttribute("aria-expanded", String(open));
    els.avatarToggleBtn.querySelector(".avatar-toggle-label").textContent = open
      ? "Done"
      : "Change";
    if (open) {
      void loadAvatarGroups().then(() => {
        // Now that the list is visible it can scroll to the current group.
        requestAnimationFrame(() => {
          if (avatarPicker.groupId) scrollToAvatarGroup(avatarPicker.groupId, false);
        });
      });
    }
  }

  // ----- Emoji profile picture -----

  const avatarPicker = {
    groups: null,
    loading: null,
    groupId: null,
    saving: false,
    autoScrolling: false,
    autoScrollTimer: 0,
  };

  async function loadAvatarGroups() {
    if (avatarPicker.groups) return;
    if (!avatarPicker.loading) {
      avatarPicker.loading = fetch("/api/profile/avatars")
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((data) => {
          avatarPicker.groups = Array.isArray(data.groups) ? data.groups : [];
        })
        .catch((err) => {
          console.warn("load avatars failed", err);
          avatarPicker.loading = null;
        });
    }
    await avatarPicker.loading;
    renderAvatarPicker();
  }

  function renderAvatarPicker() {
    const groups = avatarPicker.groups;
    if (!groups || !groups.length || els.avatarGrid.childElementCount) {
      paintAvatarChoice();
      return;
    }

    for (const group of groups) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "avatar-tab";
      tab.role = "tab";
      tab.dataset.group = group.id;
      tab.textContent = `${group.emojis[0]} ${group.label}`;
      els.avatarTabs.append(tab);

      // One scrolling list, a titled section per group.
      const section = document.createElement("section");
      section.className = "avatar-section";
      section.dataset.section = group.id;
      const title = document.createElement("p");
      title.className = "avatar-section-title";
      title.textContent = group.label;
      const grid = document.createElement("div");
      grid.className = "avatar-section-grid";
      for (const emoji of group.emojis) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "avatar-option";
        btn.role = "radio";
        btn.dataset.emoji = emoji;
        btn.textContent = emoji;
        btn.setAttribute("aria-label", `Use ${emoji} as profile picture`);
        grid.append(btn);
      }
      section.append(title, grid);
      els.avatarGrid.append(section);
    }

    // Open at the group holding the current pick.
    const own = groups.find((g) => g.emojis.includes(state.avatar));
    avatarPicker.groupId = (own || groups[0]).id;
    paintAvatarChoice();
    scrollToAvatarGroup(avatarPicker.groupId, false);
  }

  function avatarSection(groupId) {
    return els.avatarGrid.querySelector(`[data-section="${groupId}"]`);
  }

  /** Scrolls the emoji list (not the page) to a group's section. */
  function scrollToAvatarGroup(groupId, smooth = true) {
    const section = avatarSection(groupId);
    if (!section) return;
    avatarPicker.autoScrolling = smooth;
    els.avatarGrid.scrollTo({ top: section.offsetTop, behavior: smooth ? "smooth" : "instant" });
    if (smooth) {
      clearTimeout(avatarPicker.autoScrollTimer);
      avatarPicker.autoScrollTimer = setTimeout(() => {
        avatarPicker.autoScrolling = false;
      }, 700);
    }
    revealAvatarTab(groupId);
  }

  /** Keeps the active category chip visible in the horizontal tab strip. */
  function revealAvatarTab(groupId) {
    const tab = els.avatarTabs.querySelector(`[data-group="${groupId}"]`);
    if (!tab) return;
    const strip = els.avatarTabs;
    const left = tab.offsetLeft - strip.offsetLeft;
    if (left < strip.scrollLeft || left + tab.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollTo({ left: Math.max(0, left - 16), behavior: "smooth" });
    }
  }

  /** Reflects state.avatar in the preview, header, tabs and grid. */
  function paintAvatarChoice() {
    const label = state.name || state.userId || "?";
    setAvatar(els.avatarPreview, label, state.avatar);
    setAvatar(els.selfAvatar, label, state.avatar);
    els.avatarResetBtn.hidden = !state.avatar;
    els.avatarTabs.querySelectorAll("[data-group]").forEach((tab) => {
      const on = tab.dataset.group === avatarPicker.groupId;
      tab.classList.toggle("active", on);
      tab.setAttribute("aria-selected", String(on));
    });
    els.avatarGrid.querySelectorAll("[data-emoji]").forEach((btn) => {
      const on = btn.dataset.emoji === state.avatar;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-checked", String(on));
    });
  }

  async function saveAvatar(avatar) {
    if (avatarPicker.saving || avatar === state.avatar) return;
    const previous = state.avatar;
    avatarPicker.saving = true;
    state.avatar = avatar; // optimistic: feels instant, reverted on failure
    paintAvatarChoice();
    els.avatarStatus.hidden = true;
    try {
      const res = await fetch("/api/profile/avatar", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${state.token}`,
        },
        body: JSON.stringify({ avatar }),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save your profile picture.");
    } catch (err) {
      state.avatar = previous;
      paintAvatarChoice();
      els.avatarStatus.hidden = false;
      els.avatarStatus.className = "form-status bad";
      els.avatarStatus.textContent =
        err instanceof TypeError ? "Network error. Try again." : err.message;
    } finally {
      avatarPicker.saving = false;
    }
  }

  els.avatarTabs.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-group]");
    if (!tab) return;
    avatarPicker.groupId = tab.dataset.group;
    paintAvatarChoice();
    scrollToAvatarGroup(tab.dataset.group);
  });

  // Scroll-spy: the tab follows the section being looked at.
  let avatarSpyFrame = 0;
  els.avatarGrid.addEventListener(
    "scroll",
    () => {
      if (avatarSpyFrame) return;
      avatarSpyFrame = requestAnimationFrame(() => {
        avatarSpyFrame = 0;
        if (avatarPicker.autoScrolling) return;
        const top = els.avatarGrid.scrollTop + 12;
        let current = null;
        for (const section of els.avatarGrid.querySelectorAll("[data-section]")) {
          if (section.offsetTop <= top) current = section.dataset.section;
        }
        // At the very bottom, the last (short) section is the one in view.
        const grid = els.avatarGrid;
        if (grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 2) {
          const all = grid.querySelectorAll("[data-section]");
          current = all[all.length - 1]?.dataset.section ?? current;
        }
        if (current && current !== avatarPicker.groupId) {
          avatarPicker.groupId = current;
          paintAvatarChoice();
          revealAvatarTab(current);
        }
      });
    },
    { passive: true },
  );
  els.avatarGrid.addEventListener("scrollend", () => {
    avatarPicker.autoScrolling = false;
  });

  els.avatarGrid.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-emoji]");
    if (btn) void saveAvatar(btn.dataset.emoji);
  });

  els.avatarResetBtn.addEventListener("click", () => void saveAvatar(null));

  els.avatarToggleBtn.addEventListener("click", () => {
    setAvatarPickerOpen(!els.avatarPickerBody.classList.contains("open"));
  });

  // Tapping the big preview opens the picker too.
  els.avatarPreview.addEventListener("click", () => setAvatarPickerOpen(true));

  function setPasswordStatus(message, kind) {
    els.passwordStatus.hidden = !message;
    els.passwordStatus.textContent = message || "";
    els.passwordStatus.className = `form-status${kind ? ` ${kind}` : ""}`;
  }

  function resetPasswordForm() {
    els.passwordForm.reset();
    setPasswordStatus("");
    els.passwordSubmit.disabled = false;
    setPasswordVisibility(false);
  }

  function setPasswordVisibility(visible) {
    els.showPasswordsToggle.checked = visible;
    for (const input of [
      els.newPasswordInput,
      els.confirmPasswordInput,
    ]) {
      input.type = visible ? "text" : "password";
    }
  }

  els.showPasswordsToggle.addEventListener("change", () => {
    setPasswordVisibility(els.showPasswordsToggle.checked);
  });

  els.passwordForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const newPassword = els.newPasswordInput.value;
    const confirm = els.confirmPasswordInput.value;

    if (newPassword.length < 6) {
      setPasswordStatus("New password must be at least 6 characters.", "bad");
      els.newPasswordInput.focus();
      return;
    }
    if (newPassword !== confirm) {
      setPasswordStatus("New passwords don't match.", "bad");
      els.confirmPasswordInput.focus();
      return;
    }

    els.passwordSubmit.disabled = true;
    setPasswordStatus("Updating…", "");
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${state.token}`,
        },
        body: JSON.stringify({ newPassword }),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPasswordStatus(data.error || "Could not change password.", "bad");
        els.newPasswordInput.focus();
        return;
      }
      els.passwordForm.reset();
      setPasswordVisibility(false);
      const others = Number(data.signedOutSessions) || 0;
      setPasswordStatus(
        others > 0
          ? `Password updated. Signed out ${others} other session${others === 1 ? "" : "s"}.`
          : "Password updated.",
        "ok",
      );
    } catch (err) {
      console.warn("change password failed", err);
      setPasswordStatus("Network error. Try again.", "bad");
    } finally {
      els.passwordSubmit.disabled = false;
    }
  });

  els.profileLogoutBtn.addEventListener("click", () => logout());

  // The greeting card in the header opens Profile (Log out lives there).
  els.profileChip.addEventListener("click", () => switchTab("profile"));

  els.authSwitch.addEventListener("click", () => {
    setAuthMode(state.authMode === "login" ? "register" : "login");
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

  socket.on("user:registered", ({ userId, name, email, avatar, iceServers }) => {
    showSignedIn({ userId, name, email, avatar, iceServers });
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
      if (!state.callId) setDialBusy(false);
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
  async function placeCall(to, label, video = false) {
    if (!state.userId || state.callId || els.callBtn.disabled) return;
    if (!to) return;
    ensureAudioCtx();
    setDialBusy(true);
    setCallStatus(video ? "Checking camera and microphone…" : "Checking microphone…");
    try {
      // Safari/macOS: must unlock mic (and camera) during the click, not after call:accepted
      await acquireCallMedia(video);
    } catch (err) {
      console.error("getUserMedia failed", err);
      setDialBusy(false);
      setCallStatus(micErrorMessage(err), "bad");
      showMicHelp(err);
      return;
    }
    setCallStatus(video ? "Checking your internet\u2026" : "Checking your connection\u2026");
    const net = await checkNetwork(video);
    if (state.callId) return; // a call came in meanwhile
    if (!net.ok) {
      if (video && net.reason !== "offline" && net.reason !== "unreachable") {
        dropCamera();
        setDialBusy(false);
        setCallStatus("Internet too slow for a video call", "bad");
        showNetSheet(net, () => void placeCall(to, label, false));
      } else {
        stopLocalStream();
        setDialBusy(false);
        setCallStatus(
          net.reason === "offline"
            ? "You're offline"
            : net.reason === "latency"
              ? "Your connection is too slow to call right now"
              : "Can't reach Vaani. Check your internet.",
          "bad",
        );
        if (video || net.reason === "offline") showNetSheet(net, null);
      }
      return;
    }
    if (video && tierForKbps(net.upKbps) >= 2) {
      showToast(
        `Your internet is slow (${formatKbps(Math.min(net.downKbps, net.upKbps))}), so video starts in ${VIDEO_TIERS[tierForKbps(net.upKbps)].label.toLowerCase()} quality to stay smooth.`,
        "warn",
      );
    }
    setCallStatus(`Calling ${label}…`);
    socket.emit("call:initiate", { to, video });
  }

  els.callForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const to = els.targetInput.value.trim();
    void placeCall(to, to);
  });

  els.videoCallBtn.addEventListener("click", () => {
    if (!els.callForm.reportValidity()) return;
    const to = els.targetInput.value.trim();
    void placeCall(to, to, true);
  });

  socket.on("call:ringing", ({ callId, to, toAvatar, media }) => {
    state.callId = callId;
    state.media = media === "video" ? "video" : "audio";
    state.peerId = to;
    state.peerAvatar = toAvatar || null;
    state.role = "caller";
    showOutgoing(to);
    setCallStatus("Ringing…", "warn");
  });

  socket.on("call:busy", ({ to }) => {
    stopLocalStream();
    setDialBusy(false);
    setCallStatus(`${to} is busy`, "warn");
  });

  socket.on("call:unavailable", ({ to }) => {
    stopLocalStream();
    setDialBusy(false);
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

  socket.on("call:incoming", ({ callId, from, fromAvatar, media }) => {
    state.callId = callId;
    state.media = media === "video" ? "video" : "audio";
    state.peerId = from;
    state.peerAvatar = fromAvatar || null;
    state.role = "callee";
    showIncoming(from);
    els.pickupVoiceBtn.hidden = state.media !== "video";
    // Check the internet while it rings, so answering is not delayed.
    state.incomingNetCheck =
      state.media === "video" ? checkNetwork(true).catch(() => null) : null;
  });

  /**
   * Answer. A video call is answered with video only when this connection
   * can carry it; otherwise as voice (the caller is told why).
   */
  async function answerCall(voiceOnly) {
    if (!state.callId) return;
    ensureAudioCtx();
    const callId = state.callId;
    const wantVideo = state.media === "video" && !voiceOnly;
    els.pickupBtn.disabled = true;
    els.pickupVoiceBtn.disabled = true;
    setCallStatus(
      wantVideo ? "Checking camera and microphone…" : "Checking microphone…",
      "warn",
    );
    try {
      // Safari/macOS: unlock mic (and camera) on the Pick Up tap
      await acquireCallMedia(wantVideo);
    } catch (err) {
      console.error("getUserMedia failed", err);
      els.pickupBtn.disabled = false;
      els.pickupVoiceBtn.disabled = false;
      socket.emit("call:reject", { callId });
      endLocalCall(micErrorMessage(err), "bad");
      showMicHelp(err);
      return;
    }

    let video = wantVideo;
    if (wantVideo) {
      setCallStatus("Checking your internet\u2026", "warn");
      const net = (await state.incomingNetCheck) || (await checkNetwork(true).catch(() => null));
      if (net && !net.ok) {
        video = false;
        state.callNotice = `${netProblemText(net).split(". ")[0]}, so this is a voice call.`;
      }
    }
    els.pickupBtn.disabled = false;
    els.pickupVoiceBtn.disabled = false;
    if (!isActiveCall(callId)) {
      stopLocalStream();
      return;
    }
    if (state.media === "video" && !video) {
      dropCamera();
      socket.emit("call:accept", { callId, video: false, reason: voiceOnly ? "choice" : "network" });
    } else {
      socket.emit("call:accept", { callId, ...(state.media === "video" ? { video: true } : {}) });
    }
  }

  els.pickupBtn.addEventListener("click", () => void answerCall(false));
  els.pickupVoiceBtn.addEventListener("click", () => void answerCall(true));

  els.cutBtn.addEventListener("click", () => {
    if (!state.callId) return;
    socket.emit("call:reject", { callId: state.callId });
    endLocalCall("Call declined");
  });

  // ---------------------------------------------------------------------------
  // Connected / ended
  // ---------------------------------------------------------------------------

  socket.on("call:accepted", ({ callId, media, downgraded }) => {
    if (state.callId && state.callId !== callId) return;
    state.callId = callId;
    if (media === "video" || media === "audio") state.media = media;
    if (downgraded) {
      dropCamera();
      if (state.role === "caller") {
        const peer = state.peerId || "They";
        state.callNotice =
          downgraded === "network"
            ? `${peer}'s internet is too slow for video, so this is a voice call.`
            : `${peer} answered with voice only.`;
      }
    }
    showInCall(state.peerId || "peer");
    if (state.callNotice) {
      // On the call screen for a while: a toast would be gone before it is read.
      netMon.notice = { text: state.callNotice, until: Date.now() + 12_000 };
      state.callNotice = null;
      renderNetwork();
      setTimeout(renderNetwork, 12_100);
    }
    if (state.media === "video" && !state.cameraOn) {
      // They should see a name, not wait for a picture that is not coming.
      socket.emit("call:camera", { callId, on: false });
    }
    setCallStatus(state.media === "video" ? "Connecting video…" : "Connecting audio…", "warn");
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

  els.cameraBtn.addEventListener("click", () => {
    void setCamera(!state.cameraOn);
  });

  els.flipBtn.addEventListener("click", () => {
    void flipCamera();
  });

  socket.on("call:camera", ({ callId, on }) => {
    if (!isActiveCall(callId)) return;
    state.remoteCameraOn = Boolean(on);
    updateRemoteVideoView();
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
