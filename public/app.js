(() => {
  'use strict';

  const screens = {
    loading: document.getElementById('loadingScreen'),
    waiting: document.getElementById('waitingScreen'),
    expired: document.getElementById('expiredScreen'),
    intro: document.getElementById('introScreen'),
    gate: document.getElementById('gateScreen'),
    experience: document.getElementById('experienceView')
  };

  const els = {
    previewBadge: document.getElementById('previewBadge'),
    progressFill: document.getElementById('progressFill'),
    waitingEyebrow: document.getElementById('waitingEyebrow'),
    waitingTitle: document.getElementById('waitingTitle'),
    waitingSubtitle: document.getElementById('waitingSubtitle'),
    cdDays: document.getElementById('cdDays'),
    cdHours: document.getElementById('cdHours'),
    cdMinutes: document.getElementById('cdMinutes'),
    cdSeconds: document.getElementById('cdSeconds'),
    expiredEyebrow: document.getElementById('expiredEyebrow'),
    expiredTitle: document.getElementById('expiredTitle'),
    expiredSubtitle: document.getElementById('expiredSubtitle'),
    introEyebrow: document.getElementById('introEyebrow'),
    introName: document.getElementById('introName'),
    introContinueBtn: document.getElementById('introContinueBtn'),
    confettiCanvas: document.getElementById('confettiCanvas'),
    gateCard: document.getElementById('gateCard'),
    gateName: document.getElementById('gateName'),
    gateHint: document.getElementById('gateHint'),
    gateForm: document.getElementById('gateForm'),
    passwordInput: document.getElementById('passwordInput'),
    gateBtn: document.getElementById('gateBtn'),
    gateFeedback: document.getElementById('gateFeedback'),
    heroName: document.getElementById('heroName'),
    heroAge: document.getElementById('heroAge'),
    timeline: document.getElementById('timelineContainer'),
    closingSection: document.getElementById('closingSection'),
    closingLines: document.getElementById('closingLines'),
    closingTitle: document.getElementById('closingTitle'),
    closingSignature: document.getElementById('closingSignature'),
    dustCanvas: document.getElementById('dustCanvas'),
    audio: document.getElementById('bgAudio'),
    audioWidget: document.getElementById('audioWidget'),
    audioToggle: document.getElementById('audioToggle'),
    audioLabel: document.getElementById('audioLabel'),
    audioMenuBtn: document.getElementById('audioMenuBtn'),
    audioPopover: document.getElementById('audioPopover'),
    audioTrackList: document.getElementById('audioTrackList')
  };

  let state = {
    countdownTimer: null,
    expireTimer: null,
    serverOffsetMs: 0,
    experience: null,
    tracks: [],
    currentTrackIndex: 0,
    audioVolume: 0.6,
    isAudioUnlocked: false,
    userPausedAudio: false,
    audioBound: false,
    autoplayFallbackBound: false,
    trackLoaded: false,
    fadeTimer: null,
    revealObserver: null,
    videoObserver: null,
    activeVideo: null,
    resumeAudioAfterVideo: false,
    dustStarted: false,
    introShown: false,
    confettiRaf: null,
    confettiParticles: [],
    pendingUnlocked: false
  };

  function showScreen(name) {
    Object.entries(screens).forEach(([key, node]) => {
      node.hidden = key !== name;
    });
    if (name !== 'experience') {
      els.audioWidget.hidden = true;
      els.progressFill.style.width = '0%';
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pad2(n) {
    return String(Math.max(0, Math.floor(n))).padStart(2, '0');
  }

  // ---- Countdown before 23 Dec 00:00 ----
  function startCountdown(targetIso) {
    clearInterval(state.countdownTimer);
    const targetMs = Date.parse(targetIso);

    const tick = () => {
      const nowMs = Date.now() + state.serverOffsetMs;
      const diff = targetMs - nowMs;
      if (diff <= 0) {
        clearInterval(state.countdownTimer);
        bootstrap();
        return;
      }
      const totalSec = Math.floor(diff / 1000);
      const days = Math.floor(totalSec / 86400);
      const hours = Math.floor((totalSec % 86400) / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const secs = totalSec % 60;
      els.cdDays.textContent = pad2(days);
      els.cdHours.textContent = pad2(hours);
      els.cdMinutes.textContent = pad2(mins);
      els.cdSeconds.textContent = pad2(secs);
    };

    tick();
    state.countdownTimer = setInterval(tick, 1000);
  }

  // ---- Live expiration watch (closes automatically at 23:59:59) ----
  function watchExpiry(win) {
    clearTimeout(state.expireTimer);
    if (win.preview) return;
    const endMs = Date.parse(win.end);
    const nowMs = Date.now() + state.serverOffsetMs;
    const remaining = endMs - nowMs;
    if (remaining <= 0) {
      fadeOutAudio();
      showScreen('expired');
      return;
    }
    if (remaining < 1000 * 60 * 60 * 48) {
      state.expireTimer = setTimeout(() => {
        fadeOutAudio();
        bootstrap();
      }, remaining + 500);
    }
  }

  // ---- Scroll progress bar ----
  function initScrollProgress() {
    const update = () => {
      if (screens.experience.hidden) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const pct = max > 0 ? Math.min(100, Math.max(0, (window.scrollY / max) * 100)) : 0;
      els.progressFill.style.width = `${pct.toFixed(1)}%`;
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    update();
  }

  // ---- IntersectionObserver for smooth fade-ins ----
  function ensureRevealObserver() {
    if (state.revealObserver) return state.revealObserver;
    state.revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            state.revealObserver.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.14, rootMargin: '0px 0px -6% 0px' }
    );
    return state.revealObserver;
  }

  function observeReveals(root = document) {
    const obs = ensureRevealObserver();
    root.querySelectorAll('.reveal:not(.is-visible)').forEach((el) => obs.observe(el));
  }

  // ---- Audio Player ----
  function setupAudio(tracks, volume = 0.6) {
    state.tracks = Array.isArray(tracks) ? tracks : [];
    state.audioVolume = typeof volume === 'number' ? Math.max(0.05, Math.min(1, volume)) : 0.6;

    if (!state.tracks.length) {
      els.audioWidget.hidden = true;
      return;
    }

    els.audioWidget.hidden = false;
    els.audioTrackList.innerHTML = '';
    state.tracks.forEach((track, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'track-item';
      btn.dataset.idx = String(idx);
      btn.textContent = track.title;
      btn.addEventListener('click', () => {
        loadAndPlayTrack(idx, true);
        els.audioPopover.hidden = true;
      });
      els.audioTrackList.appendChild(btn);
    });

    if (!state.audioBound) {
      state.audioBound = true;
      els.audio.addEventListener('ended', () => {
        if (!state.tracks.length) return;
        const next = (state.currentTrackIndex + 1) % state.tracks.length;
        loadAndPlayTrack(next, true);
      });

      els.audio.addEventListener('play', syncAudioUi);
      els.audio.addEventListener('pause', syncAudioUi);
    }

    loadTrackSource(0);
    if (!state.userPausedAudio) {
      tryAutoPlay();
    }
  }

  function bindAutoplayFallback() {
    if (state.autoplayFallbackBound) return;
    state.autoplayFallbackBound = true;
    const events = ['pointerdown', 'touchstart', 'click', 'keydown'];
    const unlockOnGesture = () => {
      if (state.userPausedAudio || !state.tracks.length) return;
      state.isAudioUnlocked = true;
      fadeInPlay();
      if (!els.audio.paused) cleanup();
    };
    const cleanup = () => {
      events.forEach((ev) => document.removeEventListener(ev, unlockOnGesture));
      state.autoplayFallbackBound = false;
    };
    events.forEach((ev) => document.addEventListener(ev, unlockOnGesture, { passive: true }));
    els.audio.addEventListener('playing', cleanup, { once: true });
  }

  function tryAutoPlay() {
    if (!state.tracks.length || state.userPausedAudio) return;
    const p = fadeInPlay();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        // Browser blocked unmuted autoplay before gesture; start automatically on first touch
        bindAutoplayFallback();
      });
    }
  }

  function loadTrackSource(idx) {
    if (!state.tracks[idx]) return;
    state.trackLoaded = true;
    state.currentTrackIndex = idx;
    els.audio.src = state.tracks[idx].url;
    els.audioLabel.textContent = state.tracks[idx].title;
    els.audioTrackList.querySelectorAll('.track-item').forEach((item) => {
      item.classList.toggle('is-active', Number(item.dataset.idx) === idx);
    });
  }

  function loadAndPlayTrack(idx, withFade = true) {
    state.userPausedAudio = false;
    state.resumeAudioAfterVideo = false;
    if (state.activeVideo && !state.activeVideo.paused) {
      const vid = state.activeVideo;
      state.activeVideo = null;
      vid.pause();
    }
    loadTrackSource(idx);
    if (withFade) fadeInPlay();
    else els.audio.play().catch(() => {});
  }

  function fadeInPlay() {
    clearInterval(state.fadeTimer);
    els.audio.muted = false;
    els.audio.volume = 0.05;
    const p = els.audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        state.isAudioUnlocked = true;
        clearInterval(state.fadeTimer);
        let step = 0;
        const steps = 16;
        const target = state.audioVolume;
        state.fadeTimer = setInterval(() => {
          step += 1;
          els.audio.volume = Math.min(target, (target * step) / steps);
          if (step >= steps) {
            clearInterval(state.fadeTimer);
            state.fadeTimer = null;
          }
        }, 70);
        syncAudioUi();
      }).catch(() => {
        syncAudioUi();
      });
    }
    return p;
  }

  function fadeOutAudio() {
    clearInterval(state.fadeTimer);
    if (els.audio.paused) return;
    let vol = els.audio.volume;
    state.fadeTimer = setInterval(() => {
      vol -= 0.05;
      if (vol <= 0.01) {
        clearInterval(state.fadeTimer);
        state.fadeTimer = null;
        els.audio.pause();
        els.audio.volume = state.audioVolume;
        syncAudioUi();
      } else {
        els.audio.volume = vol;
      }
    }, 60);
  }

  function syncAudioUi() {
    const playing = !els.audio.paused && !els.audio.ended;
    els.audioWidget.classList.toggle('is-playing', playing);
    const track = state.tracks[state.currentTrackIndex];
    els.audioLabel.textContent = track ? track.title : 'Müzik';
  }

  els.audioToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!state.tracks.length) return;
    if (els.audio.paused) {
      state.userPausedAudio = false;
      state.resumeAudioAfterVideo = false;
      state.isAudioUnlocked = true;
      if (state.activeVideo && !state.activeVideo.paused) {
        const vid = state.activeVideo;
        state.activeVideo = null;
        vid.pause();
      }
      fadeInPlay();
    } else {
      state.userPausedAudio = true;
      state.resumeAudioAfterVideo = false;
      clearInterval(state.fadeTimer);
      els.audio.pause();
    }
  });

  els.audioMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    els.audioPopover.hidden = !els.audioPopover.hidden;
  });

  document.addEventListener('click', (e) => {
    if (!els.audioPopover.hidden && !els.audioWidget.contains(e.target)) {
      els.audioPopover.hidden = true;
    }
  });

  // ---- Build interleaved timeline (media + 10 questions) ----
  function buildSequence(mediaItems, questions) {
    const seq = [];
    const totalMedia = mediaItems.length;
    const totalQ = questions.length;

    if (totalQ === 0) {
      mediaItems.forEach((m) => seq.push({ kind: 'media', data: m }));
      return seq;
    }

    // Group media evenly into (totalQ + 1) gentle stretches
    const perGroup = totalMedia / (totalQ + 1);
    let mediaCursor = 0;

    for (let qi = 0; qi < totalQ; qi++) {
      const targetEnd = qi === 0
        ? Math.max(totalMedia > 0 ? 1 : 0, Math.round(perGroup))
        : Math.round(perGroup * (qi + 1));

      while (mediaCursor < Math.min(totalMedia, targetEnd)) {
        seq.push({ kind: 'media', data: mediaItems[mediaCursor++] });
      }
      seq.push({ kind: 'question', data: questions[qi] });
    }

    while (mediaCursor < totalMedia) {
      seq.push({ kind: 'media', data: mediaItems[mediaCursor++] });
    }
    return seq;
  }

  function createTapeClass(idx) {
    const options = ['tape-top', 'tape-tilt-left', 'tape-tilt-right', 'tape-top'];
    return options[idx % options.length];
  }

  function createTilt(idx) {
    const tilts = [-1.4, 1.1, -0.8, 1.5, -1.1, 0.9];
    return `${tilts[idx % tilts.length]}deg`;
  }

  function ensureVideoVisibilityObserver() {
    if (state.videoObserver) return state.videoObserver;
    state.videoObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const video = entry.target;
          if ((!entry.isIntersecting || entry.intersectionRatio < 0.25) && !video.paused) {
            video.pause();
          }
        }
      },
      { threshold: [0, 0.25] }
    );
    return state.videoObserver;
  }

  function resumeMusicIfNeeded() {
    if (state.resumeAudioAfterVideo && !state.userPausedAudio && state.tracks.length && !screens.experience.hidden) {
      state.resumeAudioAfterVideo = false;
      fadeInPlay();
    }
  }

  function renderMediaCard(item, idx) {
    const slot = document.createElement('section');
    slot.className = 'moment-slot';

    const polaroid = document.createElement('figure');
    polaroid.className = 'polaroid reveal';
    polaroid.style.setProperty('--tilt', createTilt(idx));

    const tape = document.createElement('div');
    tape.className = `tape ${createTapeClass(idx)}`;
    tape.setAttribute('aria-hidden', 'true');
    polaroid.appendChild(tape);

    const frame = document.createElement('div');
    frame.className = 'polaroid-frame';

    if (item.kind === 'photo') {
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.displayDate || 'Anı';
      img.loading = 'lazy';
      img.decoding = 'async';
      frame.appendChild(img);
    } else if (item.kind === 'video') {
      const wrap = document.createElement('div');
      wrap.className = 'video-wrap';

      const video = document.createElement('video');
      video.src = item.url;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'metadata';
      video.loop = true;

      const playBtn = document.createElement('div');
      playBtn.className = 'video-play-btn';
      playBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10.5-6.5L8 5.5z"/></svg>`;

      wrap.addEventListener('click', () => {
        if (video.paused) {
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      });

      video.addEventListener('play', () => {
        const prev = state.activeVideo;
        state.activeVideo = video;
        wrap.classList.add('is-playing');
        // Pause any other playing video without resuming background music
        if (prev && prev !== video && !prev.paused) {
          prev.pause();
        }
        // Pause background music while video plays
        if (!els.audio.paused) {
          state.resumeAudioAfterVideo = true;
          clearInterval(state.fadeTimer);
          els.audio.pause();
          syncAudioUi();
        }
      });

      const handleVideoStop = () => {
        wrap.classList.remove('is-playing');
        if (state.activeVideo === video) {
          state.activeVideo = null;
          resumeMusicIfNeeded();
        }
      };

      video.addEventListener('pause', handleVideoStop);
      video.addEventListener('ended', handleVideoStop);

      ensureVideoVisibilityObserver().observe(video);

      wrap.appendChild(video);
      wrap.appendChild(playBtn);
      frame.appendChild(wrap);
    } else {
      // Tasteful placeholder until photos/videos are placed into assets/
      const isVid = item.kind === 'placeholder-video';
      const art = document.createElement('div');
      art.className = `placeholder-art ratio-${item.ratio || 'portrait'}`;
      art.innerHTML = `
        <span>${isVid ? 'video anısı' : 'fotoğraf anısı'}</span>
        <small>${escapeHtml(item.slotLabel)}</small>
      `;
      frame.appendChild(art);
    }

    polaroid.appendChild(frame);

    if (item.displayDate) {
      const cap = document.createElement('figcaption');
      cap.className = 'polaroid-date';
      cap.textContent = item.displayDate;
      polaroid.appendChild(cap);
    }

    slot.appendChild(polaroid);
    return slot;
  }

  function renderQuestionCard(q, totalQ, onPassed) {
    const slot = document.createElement('section');
    slot.className = 'question-slot';

    const card = document.createElement('div');
    card.className = 'question-card reveal';
    card.style.setProperty('--tilt', '0deg');

    const numStr = String(q.id).padStart(2, '0');
    const totalStr = String(totalQ).padStart(2, '0');
    const typeLabel = q.type === 'locked' ? 'kilitli' : 'serbest';

    card.innerHTML = `
      <div class="question-meta">
        <span>${numStr} / ${totalStr}</span>
        <span class="q-badge">${typeLabel}</span>
      </div>
      <h2 class="question-prompt">${escapeHtml(q.prompt)}</h2>
    `;

    if (q.passed) {
      const done = document.createElement('div');
      done.className = 'question-answered';
      done.innerHTML = `
        <p class="answered-text">${escapeHtml(q.savedAnswer)}</p>
        <span class="answered-tag">${q.type === 'locked' ? 'açıldı' : 'bırakıldı'}</span>
      `;
      card.appendChild(done);
    } else {
      const form = document.createElement('form');
      form.className = 'question-form';
      form.autocomplete = 'off';

      const input = document.createElement('textarea');
      input.className = 'question-textarea';
      input.rows = 1;
      input.placeholder = q.placeholder || 'Cevabını buraya yaz...';
      input.maxLength = 1200;
      input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
      });

      const hintEl = document.createElement('p');
      hintEl.className = 'q-hint';
      hintEl.hidden = true;

      const feedback = document.createElement('p');
      feedback.className = 'form-feedback';

      const actions = document.createElement('div');
      actions.className = 'question-actions';

      const btn = document.createElement('button');
      btn.type = 'submit';
      btn.className = 'soft-btn';
      btn.textContent = q.type === 'locked' ? 'Kilidi aç' : 'Devam et';

      actions.appendChild(feedback);
      actions.appendChild(btn);

      form.appendChild(input);
      form.appendChild(hintEl);
      form.appendChild(actions);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const answer = input.value.trim();
        if (!answer) {
          feedback.textContent = 'Küçük de olsa bir şey yaz.';
          return;
        }
        btn.disabled = true;
        feedback.textContent = '';

        try {
          const res = await fetch('/api/answer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questionId: q.id, answer })
          });
          if (res.status === 410) {
            fadeOutAudio();
            showScreen('expired');
            return;
          }
          const data = await res.json();
          if (!res.ok || !data.ok) {
            feedback.textContent = data.error || 'Bir sorun oldu, tekrar dene.';
            btn.disabled = false;
            return;
          }

          if (!data.passed) {
            card.classList.remove('is-shake');
            void card.offsetWidth;
            card.classList.add('is-shake');
            feedback.textContent = data.message || 'Tekrar dene.';
            if (data.hint && data.wrongCount >= 1) {
              hintEl.textContent = `İpucu: ${data.hint}`;
              hintEl.hidden = false;
            }
            btn.disabled = false;
            return;
          }

          // Passed! Update card gently and reveal next stretch
          q.passed = true;
          q.savedAnswer = data.savedAnswer || answer;
          form.remove();
          const done = document.createElement('div');
          done.className = 'question-answered fade-in-up';
          done.innerHTML = `
            <p class="answered-text">${escapeHtml(q.savedAnswer)}</p>
            <span class="answered-tag">${q.type === 'locked' ? 'açıldı' : 'bırakıldı'}</span>
          `;
          card.appendChild(done);

          if (typeof onPassed === 'function') {
            onPassed(slot);
          }
        } catch {
          feedback.textContent = 'Bağlantı koptu, tekrar dene.';
          btn.disabled = false;
        }
      });

      card.appendChild(form);
    }

    slot.appendChild(card);
    return slot;
  }

  function renderTimeline(data) {
    const seq = buildSequence(data.media.items || [], data.questions || []);
    const totalQ = (data.questions || []).length;

    // Render progressively: everything up to (and including) the first unanswered question
    const rerenderProgression = (justUnlockedSlot = null) => {
      // Find first unanswered question index in seq
      const firstLockedIdx = seq.findIndex((s) => s.kind === 'question' && !s.data.passed);
      const visibleEnd = firstLockedIdx === -1 ? seq.length - 1 : firstLockedIdx;

      const existingCount = Number(els.timeline.dataset.renderedCount || '0');
      let mediaIdx = Number(els.timeline.dataset.mediaCount || '0');

      for (let i = existingCount; i <= visibleEnd; i++) {
        const entry = seq[i];
        if (!entry) continue;
        let node;
        if (entry.kind === 'media') {
          node = renderMediaCard(entry.data, mediaIdx++);
        } else {
          node = renderQuestionCard(entry.data, totalQ, (slot) => {
            // Remove old subtle cue if present
            const oldCue = slot.querySelector('.next-cue');
            if (oldCue) oldCue.remove();
            rerenderProgression(slot);
          });
        }
        els.timeline.appendChild(node);
      }

      els.timeline.dataset.renderedCount = String(visibleEnd + 1);
      els.timeline.dataset.mediaCount = String(mediaIdx);

      // Show closing section only after all questions are passed
      if (firstLockedIdx === -1) {
        els.closingSection.hidden = false;
        initDustParticles();
      } else {
        els.closingSection.hidden = true;
      }

      observeReveals(els.timeline);
      observeReveals(els.closingSection);

      if (justUnlockedSlot) {
        const cue = document.createElement('p');
        cue.className = 'next-cue fade-in-up';
        cue.textContent = firstLockedIdx === -1 ? 'son bir yer kaldı ↓' : 'devam edebilirsin ↓';
        justUnlockedSlot.appendChild(cue);
      }
    };

    els.timeline.innerHTML = '';
    els.timeline.dataset.renderedCount = '0';
    els.timeline.dataset.mediaCount = '0';
    rerenderProgression(null);
  }

  // ---- Subtle floating blush/cream dust particles on closing frame ----
  function initDustParticles() {
    if (state.dustStarted) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = els.dustCanvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    state.dustStarted = true;
    let w = 0;
    let h = 0;

    const resize = () => {
      const rect = els.closingSection.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize, { passive: true });

    const motes = Array.from({ length: 24 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.9 + Math.random() * 2.1,
      vy: 0.14 + Math.random() * 0.28,
      vx: (Math.random() - 0.5) * 0.18,
      alpha: 0.12 + Math.random() * 0.26
    }));

    const draw = () => {
      if (els.closingSection.hidden) {
        requestAnimationFrame(draw);
        return;
      }
      ctx.clearRect(0, 0, w, h);
      for (const m of motes) {
        m.y -= m.vy;
        m.x += m.vx;
        if (m.y < -8) {
          m.y = h + 8;
          m.x = Math.random() * w;
        }
        if (m.x < -8) m.x = w + 8;
        if (m.x > w + 8) m.x = -8;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(196, 132, 147, ${m.alpha})`;
        ctx.fill();
      }
      requestAnimationFrame(draw);
    };

    requestAnimationFrame(draw);
  }

  // ---- Load & mount experience ----
  async function loadExperience() {
    const res = await fetch('/api/experience', { cache: 'no-store' });
    if (res.status === 401) {
      showScreen('gate');
      return;
    }
    if (res.status === 403 || res.status === 410) {
      bootstrap();
      return;
    }
    if (!res.ok) return;

    const data = await res.json();
    state.experience = data;

    els.heroName.textContent = data.recipientName || 'Aşkın';
    els.heroAge.textContent = String(data.turningAge || 25);

    const closing = data.closing || {};
    els.closingLines.innerHTML = '';
    for (const line of closing.lines || []) {
      const p = document.createElement('p');
      p.textContent = line;
      els.closingLines.appendChild(p);
    }
    els.closingTitle.textContent = closing.title || `İyi ki doğdun, ${data.recipientName}.`;
    els.closingSignature.textContent = closing.signature || `— ${data.senderName}`;

    showScreen('experience');
    renderTimeline(data);
    setupAudio(data.media.tracks || [], data.audioVolume);
    watchExpiry(data.window);
  }

  // ---- Password Gate Submit ----
  els.gateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = els.passwordInput.value.trim();
    if (!val) {
      els.gateFeedback.textContent = 'Tarihi yazmalısın.';
      return;
    }
    els.gateBtn.disabled = true;
    els.gateFeedback.textContent = '';

    // Synchronously unlock <audio> gesture on iOS Safari before async fetch hops
    if (!state.isAudioUnlocked && !state.trackLoaded && els.audio) {
      try {
        els.audio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
        els.audio.volume = 0;
        const prime = els.audio.play();
        if (prime && typeof prime.then === 'function') {
          prime.then(() => {
            // Only pause the silent primer; NEVER pause once a real song is loaded!
            if (!state.trackLoaded) {
              els.audio.pause();
              els.audio.volume = state.audioVolume;
            }
          }).catch(() => {});
        }
      } catch {}
    }

    try {
      const res = await fetch('/api/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: val })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        els.gateCard.classList.remove('is-shake');
        void els.gateCard.offsetWidth;
        els.gateCard.classList.add('is-shake');
        els.gateFeedback.textContent = data.error || 'Tarih uymadı, tekrar dene.';
        els.gateBtn.disabled = false;
        return;
      }

      // User gesture occurred right here -> mobile audio autoplay unlocked!
      state.isAudioUnlocked = true;
      await loadExperience();
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch {
      els.gateFeedback.textContent = 'Bağlantı kurulamadı.';
      els.gateBtn.disabled = false;
    }
  });

  // ---- Nostalgic rose / blush / champagne confetti burst ----
  const CONFETTI_COLORS = [
    '#d998a7',
    '#e8b9c4',
    '#c48493',
    '#f3d6dc',
    '#e4c9a8',
    '#fffaf6',
    '#b87a89'
  ];

  function resizeConfettiCanvas() {
    const canvas = els.confettiCanvas;
    if (!canvas) return { w: window.innerWidth, h: window.innerHeight };
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  function spawnConfettiBurst(originXRatio, originYRatio, count = 52) {
    const { w, h } = resizeConfettiCanvas();
    const ox = w * originXRatio;
    const oy = h * originYRatio;

    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * Math.PI * 1.15;
      const baseAngle = -Math.PI / 2 + spread;
      const speed = 5.5 + Math.random() * 9.5;
      state.confettiParticles.push({
        x: ox,
        y: oy,
        vx: Math.cos(baseAngle) * speed,
        vy: Math.sin(baseAngle) * speed - 1.5,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 8,
        shape: Math.random() > 0.3 ? 'rect' : 'circle',
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.24,
        tilt: Math.random() * Math.PI,
        vTilt: 0.06 + Math.random() * 0.1,
        gravity: 0.16 + Math.random() * 0.08,
        drag: 0.985,
        life: 1,
        decay: 0.0042 + Math.random() * 0.0038
      });
    }

    if (!state.confettiRaf) {
      stepConfetti();
    }
  }

  function stepConfetti() {
    const canvas = els.confettiCanvas;
    const ctx = canvas ? canvas.getContext('2d') : null;
    if (!ctx) {
      state.confettiRaf = null;
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    const alive = [];
    for (const p of state.confettiParticles) {
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.x += p.vx + Math.sin(p.tilt) * 0.45;
      p.y += p.vy;
      p.rot += p.vRot;
      p.tilt += p.vTilt;
      p.life -= p.decay;

      if (p.life > 0 && p.y < h + 40) {
        alive.push(p);
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.tilt));
        ctx.fillStyle = p.color;
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.38, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
    }

    state.confettiParticles = alive;
    if (alive.length > 0 && !screens.intro.hidden) {
      state.confettiRaf = requestAnimationFrame(stepConfetti);
    } else {
      ctx.clearRect(0, 0, w, h);
      state.confettiRaf = null;
    }
  }

  function launchIntroConfetti() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    state.confettiParticles = [];
    spawnConfettiBurst(0.22, 0.56, 48);
    spawnConfettiBurst(0.78, 0.56, 48);
    setTimeout(() => {
      if (!screens.intro.hidden) {
        spawnConfettiBurst(0.5, 0.42, 42);
      }
    }, 520);
  }

  function stopConfetti() {
    if (state.confettiRaf) {
      cancelAnimationFrame(state.confettiRaf);
      state.confettiRaf = null;
    }
    state.confettiParticles = [];
    const ctx = els.confettiCanvas ? els.confettiCanvas.getContext('2d') : null;
    if (ctx) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  screens.intro.addEventListener('click', (e) => {
    if (e.target === els.introContinueBtn || els.introContinueBtn.contains(e.target)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const xRatio = Math.max(0.08, Math.min(0.92, e.clientX / Math.max(1, window.innerWidth)));
    const yRatio = Math.max(0.08, Math.min(0.88, e.clientY / Math.max(1, window.innerHeight)));
    spawnConfettiBurst(xRatio, yRatio, 28);
  });

  els.introContinueBtn.addEventListener('click', async () => {
    // User gesture right here unlocks audio on iOS Safari cleanly
    if (!state.isAudioUnlocked && !state.trackLoaded && els.audio) {
      try {
        els.audio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
        els.audio.volume = 0;
        const prime = els.audio.play();
        if (prime && typeof prime.then === 'function') {
          prime.then(() => {
            if (!state.trackLoaded) {
              els.audio.pause();
              els.audio.volume = state.audioVolume;
            }
          }).catch(() => {});
        }
      } catch {}
    }

    screens.intro.classList.add('is-leaving');
    await new Promise((r) => setTimeout(r, 380));
    stopConfetti();
    screens.intro.classList.remove('is-leaving');

    if (state.pendingUnlocked) {
      state.isAudioUnlocked = true;
      await loadExperience();
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else {
      showScreen('gate');
    }
  });

  // ---- Initial bootstrap ----
  async function bootstrap() {
    try {
      const res = await fetch('/api/status', { cache: 'no-store' });
      const data = await res.json();
      if (data.serverTime) {
        state.serverOffsetMs = Date.parse(data.serverTime) - Date.now();
      }
      els.previewBadge.hidden = !data.preview;

      if (data.waitingScreen) {
        els.waitingEyebrow.textContent = data.waitingScreen.eyebrow || '23 ARALIK';
        els.waitingTitle.textContent = data.waitingScreen.title || 'Henüz zamanı değil.';
        els.waitingSubtitle.textContent = data.waitingScreen.subtitle || '';
      }
      if (data.expiredScreen) {
        els.expiredEyebrow.textContent = data.expiredScreen.eyebrow || '23 ARALIK';
        els.expiredTitle.textContent = data.expiredScreen.title || 'Bu sayfa artık kapandı.';
        els.expiredSubtitle.textContent = data.expiredScreen.subtitle || '';
      }
      els.gateName.textContent = data.recipientName || 'Aşkın';
      els.gateHint.textContent = data.passwordHint || '';
      els.introEyebrow.textContent = `23 ARALIK · ${data.turningAge || 25}`;
      els.introName.textContent = `${data.recipientName || 'Aşkın'}.`;

      if (data.status === 'waiting') {
        showScreen('waiting');
        startCountdown(data.start);
        return;
      }
      if (data.status === 'expired') {
        showScreen('expired');
        return;
      }

      watchExpiry(data);
      state.pendingUnlocked = Boolean(data.unlocked);

      if (!state.introShown) {
        state.introShown = true;
        showScreen('intro');
        launchIntroConfetti();
        return;
      }

      if (data.unlocked) {
        await loadExperience();
      } else {
        showScreen('gate');
      }
    } catch {
      els.waitingTitle.textContent = 'Bağlantı bekleniyor.';
      showScreen('waiting');
    }
  }

  initScrollProgress();
  bootstrap();
})();
