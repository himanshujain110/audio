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


  function setCallStatus(text, kind = "") {
    els.callStatus.textContent = text || "";
    els.callStatus.className = `status-line${kind ? ` ${kind}` : ""}`;
    // The status line lives on Dial. Anywhere else, say it in a toast,
    // except steps the call screens already show.
    if (text && !QUIET_STATUS.test(text) && !dialStatusVisible()) showToast(text, kind);
  }

  const QUIET_STATUS = /^(Ready to call|Checking microphone\u2026|Ringing\u2026|Calling .*\u2026)$/;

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

  function showOutgoing(peerId) {
    setCallTitle(`Calling ${peerId}\u2026`);
    els.outgoingPanel.hidden = false;
    els.inCallPanel.hidden = true;
    els.incomingBanner.hidden = true;
    els.outgoingTarget.textContent = peerId;
    setAvatar(els.outgoingAvatar, peerId, state.peerAvatar);
  }

  function showIncoming(from) {
    setCallTitle(`\ud83d\udcde ${from} is calling\u2026`);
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
    setAvatar(els.inCallAvatar, peerId, state.peerAvatar);
    setMuted(false);
    startTimer();
    startMicMonitor();
  }

  function resetCallUi(statusText = "", kind = "") {
    setCallTitle("");
    stopMicMonitor();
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
    const sender = state.pc
      ?.getSenders()
      .find((s) => s.track === null || s.track?.kind === "audio");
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

    const audio = document.createElement("audio");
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
        els.recordingsList.querySelectorAll("audio").forEach((other) => {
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
    sub.append(dir, el("span", "call-label", label));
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
      backBtn.title = `Call ${name}`;
      backBtn.setAttribute("aria-label", `Call back ${name}`);
      backBtn.innerHTML = ICONS.phone;
      backBtn.disabled = Boolean(state.callId);
      backBtn.addEventListener("click", () => {
        void placeCall(rec.peerId, rec.peerName || "contact");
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
      showMicHelp(err);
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

  socket.on("call:ringing", ({ callId, to, toAvatar }) => {
    state.callId = callId;
    state.peerId = to;
    state.peerAvatar = toAvatar || null;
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

  socket.on("call:incoming", ({ callId, from, fromAvatar }) => {
    state.callId = callId;
    state.peerId = from;
    state.peerAvatar = fromAvatar || null;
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
      showMicHelp(err);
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
