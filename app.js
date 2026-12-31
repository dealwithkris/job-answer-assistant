(() => {
  'use strict';

  const STORAGE_KEYS = {
    theme: 'jaa_theme',
    settings: 'jaa_settings',
    profile: 'jaa_profile',
    history: 'jaa_history'
  };

  const DEFAULT_MODELS = {
    gemini: 'gemini-2.0-flash',
    groq: 'llama-3.3-70b-versatile'
  };

  const MAX_HISTORY = 20;
  let lastMarkedSentences = [];

  const $ = (id) => document.getElementById(id);

  function showBanner(message, type = 'info') {
    const el = $('statusBanner');
    el.textContent = message;
    el.className = `banner ${type}`;
    el.classList.remove('hidden');
  }

  function hideBanner() {
    $('statusBanner').classList.add('hidden');
  }

  function countWords(text) {
    const trimmed = (text || '').trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }

  function updateWordCount() {
    const count = countWords($('answerOutput').value);
    const limit = parseInt($('wordLimit').value, 10);
    const badge = $('wordCountBadge');
    badge.textContent = limit ? `${count} / ${limit} words` : `${count} word${count === 1 ? '' : 's'}`;
    badge.className = limit && count > limit ? 'badge badge-warn' : 'badge';
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    $('themeToggle').textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  }

  function loadProfile() {
    const profile = loadJSON(STORAGE_KEYS.profile, { resume: '', sample: '' });
    $('profileResume').value = profile.resume || '';
    $('writingSample').value = profile.sample || '';
  }

  function saveProfile() {
    saveJSON(STORAGE_KEYS.profile, {
      resume: $('profileResume').value.trim(),
      sample: $('writingSample').value.trim()
    });
    $('profileSavedMsg').textContent = 'Saved at ' + new Date().toLocaleTimeString();
  }

  function decodeUtf8(bytes) {
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    } catch {
      return '';
    }
  }

  function extractPdfTextFallback(bytes) {
    const raw = new TextDecoder('latin1').decode(bytes);
    const chunks = [];
    const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let match;
    while ((match = literalRegex.exec(raw)) !== null) {
      const cleaned = match[1]
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, ' ')
        .replace(/\\t/g, ' ')
        .replace(/\\\(/g, '(')
        .replace(/\\\)/g, ')')
        .replace(/\\\\/g, '\\')
        .replace(/[^\x20-\x7E\n]/g, ' ')
        .trim();
      if (cleaned.length > 2) chunks.push(cleaned);
    }
    return chunks.join(' ').replace(/\s{2,}/g, ' ').trim();
  }

  function extractDocxXmlTextFallback(bytes) {
    const raw = new TextDecoder('latin1').decode(bytes);
    const matches = raw.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [];
    return matches
      .map((tag) => tag.replace(/<[^>]+>/g, ''))
      .join(' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function extractWritingSampleFromResume(text) {
    const paragraphs = text
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter((p) => p.length >= 80);

    const narrative = paragraphs.find((p) =>
      /(summary|about|profile|overview|objective|i am|i have|experienced)/i.test(p)
    );
    const chosen = narrative || paragraphs[0] || text.slice(0, 500).trim();
    return chosen.slice(0, 900);
  }

  async function handleResumeUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    hideBanner();
    const statusEl = $('resumeUploadStatus');
    const ext = (file.name.split('.').pop() || '').toLowerCase();

    try {
      statusEl.textContent = `Reading ${file.name}...`;
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let extracted = '';

      if (ext === 'pdf') {
        extracted = extractPdfTextFallback(bytes);
      } else if (ext === 'docx') {
        extracted = extractDocxXmlTextFallback(bytes) || decodeUtf8(bytes);
      } else if (ext === 'html' || ext === 'htm') {
        const doc = new DOMParser().parseFromString(decodeUtf8(bytes), 'text/html');
        extracted = (doc.body && doc.body.innerText ? doc.body.innerText : '').trim();
      } else {
        extracted = decodeUtf8(bytes);
      }

      extracted = extracted.replace(/\u0000/g, '').replace(/\r\n/g, '\n').trim();

      if (!extracted || extracted.length < 20) {
        statusEl.textContent = 'Could not read text from this file.';
        showBanner('No selectable text found in that resume (scanned PDFs or binary DOC files may need copy-paste).', 'info');
        return;
      }

      $('profileResume').value = extracted;
      if (!$('writingSample').value.trim()) {
        $('writingSample').value = extractWritingSampleFromResume(extracted);
      }

      saveProfile();
      statusEl.textContent = `Loaded ${file.name} and auto-populated profile.`;
      showBanner(`Resume imported from ${file.name}. Review both boxes and click Save Profile if you edit anything.`, 'success');
    } catch {
      statusEl.textContent = 'Upload failed.';
      showBanner('Could not read the uploaded resume file.', 'error');
    } finally {
      event.target.value = '';
    }
  }

  function getSettings() {
    return loadJSON(STORAGE_KEYS.settings, {
      provider: 'gemini',
      apiKey: '',
      model: ''
    });
  }

  function openSettings() {
    const s = getSettings();
    $('providerSelect').value = s.provider || 'gemini';
    $('apiKeyInput').value = s.apiKey || '';
    $('modelInput').value = s.model || '';
    $('settingsModal').classList.remove('hidden');
  }

  function closeSettings() {
    $('settingsModal').classList.add('hidden');
  }

  function saveSettings() {
    const provider = $('providerSelect').value;
    const apiKey = $('apiKeyInput').value.trim();
    const model = $('modelInput').value.trim();
    saveJSON(STORAGE_KEYS.settings, { provider, apiKey, model });
    closeSettings();
    showBanner('Settings saved in your browser.', 'success');
  }

  function clearApiKey() {
    const s = getSettings();
    saveJSON(STORAGE_KEYS.settings, { ...s, apiKey: '' });
    $('apiKeyInput').value = '';
    showBanner('API key removed from your browser.', 'info');
  }

  async function callAI(systemPrompt, userPrompt) {
    if (!navigator.onLine) {
      throw new Error('No internet connection. Please check your Wi-Fi and try again.');
    }

    const { provider, apiKey, model } = getSettings();
    if (!apiKey) {
      openSettings();
      throw new Error('Please enter your Gemini or Groq API key in Settings first.');
    }

    const chosenModel = model || DEFAULT_MODELS[provider];

    let response;
    try {
      if (provider === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
            generationConfig: { temperature: 0.4 }
          })
        });
      } else {
        response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: chosenModel,
            temperature: 0.4,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt }
            ]
          })
        });
      }
    } catch {
      throw new Error('Network error while contacting the AI provider. Check your internet connection.');
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error('Wrong or unauthorized API key. Please check your key in Settings.');
    }
    if (response.status === 429) {
      throw new Error('Rate limit reached on your free tier. Wait a minute and try again.');
    }
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new Error(`API error (${response.status}): ${errText.slice(0, 180) || 'Request failed.'}`);
    }

    const data = await response.json();
    const text = provider === 'gemini'
      ? data?.candidates?.[0]?.content?.parts?.[0]?.text
      : data?.choices?.[0]?.message?.content;

    if (!text) {
      throw new Error('The AI returned an empty response. Please try again.');
    }
    return text.trim();
  }

  function setBusy(isBusy) {
    ['generateBtn', 'runLoopBtn', 'checkBtn', 'humanizeBtn'].forEach((id) => {
      $(id).disabled = isBusy;
    });
  }

  async function generateAnswer() {
    hideBanner();
    const resume = $('profileResume').value.trim();
    const sample = $('writingSample').value.trim();
    const question = $('appQuestion').value.trim();
    const jobDesc = $('jobDesc').value.trim();
    const wordLimit = $('wordLimit').value.trim();

    if (!resume) {
      showBanner('Please add your resume, skills, and experience in "1. My Profile" first.', 'info');
      return null;
    }
    if (!question) {
      showBanner('Please paste an application question first.', 'info');
      return null;
    }

    const systemPrompt = [
      'You are an honest job application writing assistant.',
      'Use ONLY facts directly stated in the user profile.',
      'NEVER invent experience, numbers, tools, degrees, or skills.',
      'If the question asks for a fact or example missing from the profile, do NOT guess—briefly ask the user for the missing detail instead.',
      'Match the tone of the user writing sample when provided. Use plain, direct language with zero clichés or fluff.'
    ].join(' ');

    const userPrompt = [
      `MY PROFILE:\n${resume}`,
      sample ? `\nMY WRITING SAMPLE:\n${sample}` : '',
      jobDesc ? `\nJOB DESCRIPTION:\n${jobDesc}` : '',
      `\nAPPLICATION QUESTION:\n${question}`,
      wordLimit ? `\nTARGET WORD LIMIT: Stay at or under ${wordLimit} words.` : ''
    ].filter(Boolean).join('\n');

    setBusy(true);
    try {
      showBanner('Generating honest answer...', 'info');
      const answer = await callAI(systemPrompt, userPrompt);
      $('answerOutput').value = answer;
      updateWordCount();
      hideBanner();
      return answer;
    } catch (err) {
      showBanner(err.message, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  }

  function extractJSON(raw) {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }

  async function runAICheck(textOverride) {
    hideBanner();
    const text = (typeof textOverride === 'string' ? textOverride : $('detectorInput').value).trim();
    if (!text) {
      showBanner('Please paste an answer into the AI Check box first.', 'info');
      return null;
    }
    $('detectorInput').value = text;

    const systemPrompt = [
      'You evaluate job application answers for robotic, generic, or AI-sounding phrasing.',
      'Return ONLY valid JSON with this exact shape:',
      '{"score": 0-100, "marked": [{"sentence": "exact sentence", "reason": "short plain reason"}]}',
      'Flag only sentences that sound overly formal, cliché (e.g., "passionate about", "leveraged", "seamlessly", "delve"), or generic.',
      'If every sentence sounds natural and specific, return "marked": [] and a low score.'
    ].join(' ');

    setBusy(true);
    try {
      showBanner('Checking for robotic phrasing...', 'info');
      const raw = await callAI(systemPrompt, `TEXT TO CHECK:\n${text}`);
      const parsed = extractJSON(raw);
      if (!parsed || typeof parsed.score !== 'number' || !Array.isArray(parsed.marked)) {
        throw new Error('Could not parse the check result. Please click "Run AI Check" again.');
      }

      lastMarkedSentences = parsed.marked;
      renderCheckResults(parsed);
      hideBanner();
      return parsed;
    } catch (err) {
      showBanner(err.message, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  }

  function renderCheckResults(result) {
    $('checkResults').classList.remove('hidden');
    $('estScoreValue').textContent = `${Math.round(result.score)}%`;

    const ext = $('externalScore').value.trim();
    $('externalScoreDisplay').textContent = ext ? `Outside detector: ${ext}` : '';

    const list = $('markedSentencesList');
    list.innerHTML = '';

    if (!result.marked.length) {
      const ok = document.createElement('p');
      ok.className = 'muted-text';
      ok.textContent = 'Nothing marked—this reads naturally.';
      list.appendChild(ok);
      return;
    }

    result.marked.forEach((item) => {
      const div = document.createElement('div');
      div.className = 'marked-item';
      div.innerHTML = `<strong>Flagged:</strong> "${escapeHTML(item.sentence)}"<br><strong>Why:</strong> ${escapeHTML(item.reason)}`;
      list.appendChild(div);
    });
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function humanizeText(textOverride, markedOverride) {
    hideBanner();
    const original = (typeof textOverride === 'string' ? textOverride : $('detectorInput').value).trim();
    const marked = markedOverride || lastMarkedSentences;
    const resume = $('profileResume').value.trim();
    const sample = $('writingSample').value.trim();

    if (!original) {
      showBanner('Please paste text to humanize first.', 'info');
      return null;
    }
    if (!marked.length) {
      showBanner('No sentences are currently marked. Run "AI Check" first.', 'info');
      return null;
    }

    const systemPrompt = [
      'Rewrite ONLY the marked sentences so they sound like a real human matching the user writing sample.',
      'Use simple everyday words, varied sentence lengths, and specific details from the user profile.',
      'Keep every fact 100% honest—do NOT invent numbers, tools, or skills.',
      'STRICT RULES: No clichés, no fake typos, no hidden/zero-width characters. Return ONLY the complete updated answer text.'
    ].join(' ');

    const userPrompt = [
      `ORIGINAL ANSWER:\n${original}`,
      `\nMARKED SENTENCES TO REWRITE:\n${marked.map((m) => `- "${m.sentence}" (${m.reason})`).join('\n')}`,
      resume ? `\nMY PROFILE FACTS:\n${resume}` : '',
      sample ? `\nMY WRITING SAMPLE (match this voice):\n${sample}` : ''
    ].filter(Boolean).join('\n');

    setBusy(true);
    try {
      showBanner('Rewriting marked sentences...', 'info');
      const rewritten = await callAI(systemPrompt, userPrompt);
      showDiff(original, rewritten, 'Manual rewrite');
      $('detectorInput').value = rewritten;
      $('answerOutput').value = rewritten;
      updateWordCount();
      hideBanner();
      return rewritten;
    } catch (err) {
      showBanner(err.message, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  }

  function showDiff(before, after, infoText) {
    $('diffBox').classList.remove('hidden');
    $('loopRoundInfo').textContent = infoText;
    $('beforeText').textContent = before;
    $('afterText').textContent = after;
  }

  async function runAutoLoop() {
    let current = $('answerOutput').value.trim();
    if (!current) {
      current = await generateAnswer();
      if (!current) return;
    }

    const initialBefore = current;
    let roundsDone = 0;

    for (let round = 1; round <= 3; round++) {
      showBanner(`Loop round ${round} of 3: checking...`, 'info');
      const check = await runAICheck(current);
      if (!check) return;

      if (check.marked.length === 0) {
        showDiff(initialBefore, current, `Stopped early after round ${round}: nothing marked.`);
        showBanner(`Done! Nothing marked after round ${round}.`, 'success');
        return;
      }

      showBanner(`Loop round ${round} of 3: rewriting ${check.marked.length} marked sentence(s)...`, 'info');
      const updated = await humanizeText(current, check.marked);
      if (!updated) return;

      current = updated;
      roundsDone = round;
    }

    showDiff(initialBefore, current, `Completed ${roundsDone} rewrite rounds.`);
    showBanner('Auto-loop complete (3 rounds). Review your answer above.', 'success');
  }

  async function copyAnswer() {
    const text = $('answerOutput').value.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showBanner('Copied to clipboard.', 'success');
    } catch {
      $('answerOutput').select();
      document.execCommand('copy');
      showBanner('Copied to clipboard.', 'success');
    }
  }

  function loadHistory() {
    return loadJSON(STORAGE_KEYS.history, []);
  }

  function saveToHistory() {
    const answer = $('answerOutput').value.trim();
    const question = $('appQuestion').value.trim() || '(No question entered)';
    if (!answer) {
      showBanner('Generate or type an answer before saving to history.', 'info');
      return;
    }
    const items = loadHistory();
    items.unshift({
      id: Date.now(),
      date: new Date().toLocaleString(),
      question,
      answer,
      words: countWords(answer)
    });
    saveJSON(STORAGE_KEYS.history, items.slice(0, MAX_HISTORY));
    renderHistory();
    showBanner('Saved to history.', 'success');
  }

  function renderHistory() {
    const container = $('historyList');
    const items = loadHistory();
    container.innerHTML = '';

    if (!items.length) {
      const p = document.createElement('p');
      p.className = 'muted-text';
      p.textContent = 'No saved answers yet.';
      container.appendChild(p);
      return;
    }

    items.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'history-item';
      card.innerHTML = `
        <div class="history-meta">
          <span>${escapeHTML(item.date)}</span>
          <span>${item.words} words</span>
        </div>
        <div class="history-q">${escapeHTML(item.question)}</div>
        <p class="history-a">${escapeHTML(item.answer)}</p>
        <div class="row-actions">
          <button class="btn btn-outline btn-sm" data-load="${item.id}">Load</button>
          <button class="btn btn-ghost btn-sm" data-del="${item.id}">Delete</button>
        </div>
      `;
      container.appendChild(card);
    });

    container.querySelectorAll('[data-load]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = loadHistory().find((x) => String(x.id) === btn.dataset.load);
        if (found) {
          $('appQuestion').value = found.question;
          $('answerOutput').value = found.answer;
          updateWordCount();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
    });

    container.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = loadHistory().filter((x) => String(x.id) !== btn.dataset.del);
        saveJSON(STORAGE_KEYS.history, next);
        renderHistory();
      });
    });
  }

  function clearHistory() {
    saveJSON(STORAGE_KEYS.history, []);
    renderHistory();
    showBanner('History cleared.', 'info');
  }

  function init() {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || 'light';
    applyTheme(savedTheme);
    loadProfile();
    renderHistory();
    updateWordCount();

    $('themeToggle').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });

    $('settingsBtn').addEventListener('click', openSettings);
    $('closeSettingsBtn').addEventListener('click', closeSettings);
    $('saveSettingsBtn').addEventListener('click', saveSettings);
    $('clearKeyBtn').addEventListener('click', clearApiKey);
    $('settingsModal').addEventListener('click', (e) => {
      if (e.target === $('settingsModal')) closeSettings();
    });

    $('resumeUploadInput').addEventListener('change', handleResumeUpload);
    $('saveProfileBtn').addEventListener('click', saveProfile);
    $('answerOutput').addEventListener('input', updateWordCount);
    $('wordLimit').addEventListener('input', updateWordCount);

    $('generateBtn').addEventListener('click', generateAnswer);
    $('runLoopBtn').addEventListener('click', runAutoLoop);
    $('copyBtn').addEventListener('click', copyAnswer);
    $('sendToCheckBtn').addEventListener('click', () => {
      $('detectorInput').value = $('answerOutput').value;
      runAICheck();
    });
    $('saveHistoryBtn').addEventListener('click', saveToHistory);

    $('checkBtn').addEventListener('click', () => runAICheck());
    $('humanizeBtn').addEventListener('click', () => humanizeText());
    $('clearHistoryBtn').addEventListener('click', clearHistory);
  }

  document.addEventListener('DOMContentLoaded', init);
})();