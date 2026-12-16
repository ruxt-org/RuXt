// Name of the command window the user signs in from.
var THIS_COMPUTER = /Mac/i.test((typeof navigator !== "undefined" && (navigator.userAgentData?.platform || navigator.platform)) || "") ? "this Mac" : "this PC";
var TERMINAL_NAME = /Win/i.test((typeof navigator !== "undefined" && (navigator.userAgentData?.platform || navigator.platform)) || "") ? "Command Prompt" : "Terminal";
(() => {
  // Keep the Blender agent's status fresh, only in workspaces that have that agent.
  setInterval(function () { try { if ((window.ruxtWorkspaceState?.agents || []).some(function (agent) { return agent.id === "lina-park-blender"; })) fetch("/api/agent/lina-park-blender/status", { cache: "no-store" }).catch(function () {}); } catch (_) {} }, 4000);
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  function detectWorkspaceLocale() {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const language = navigator.language || "";
    const region = (language.match(/[-_]([A-Z]{2}|\d{3})$/i) || [])[1]?.toUpperCase() || "";
    const zoneDefaults = {
      "Asia/Colombo": ["Sri Lanka", "LKR"], "Asia/Kolkata": ["India", "INR"], "Asia/Dhaka": ["Bangladesh", "BDT"],
      "Asia/Kathmandu": ["Nepal", "NPR"], "Asia/Karachi": ["Pakistan", "PKR"], "Asia/Dubai": ["United Arab Emirates", "AED"],
      "Asia/Singapore": ["Singapore", "SGD"], "Asia/Tokyo": ["Japan", "JPY"], "Asia/Seoul": ["South Korea", "KRW"],
      "Australia/Sydney": ["Australia", "AUD"], "Europe/London": ["United Kingdom", "GBP"], "Europe/Paris": ["France", "EUR"],
      "Europe/Berlin": ["Germany", "EUR"], "America/New_York": ["United States", "USD"], "America/Los_Angeles": ["United States", "USD"],
      "America/Toronto": ["Canada", "CAD"], "Pacific/Auckland": ["New Zealand", "NZD"]
    };
    const regionDefaults = {
      LK: ["Sri Lanka", "LKR"], IN: ["India", "INR"], BD: ["Bangladesh", "BDT"], NP: ["Nepal", "NPR"],
      PK: ["Pakistan", "PKR"], AE: ["United Arab Emirates", "AED"], SG: ["Singapore", "SGD"], AU: ["Australia", "AUD"],
      GB: ["United Kingdom", "GBP"], US: ["United States", "USD"], CA: ["Canada", "CAD"], NZ: ["New Zealand", "NZD"]
    };
    const [country, currency] = zoneDefaults[timezone] || regionDefaults[region] || ["", "USD"];
    return { timezone: timezone || "Asia/Colombo", country, currency };
  }
  const detectedWorkspaceLocale = detectWorkspaceLocale();
  function normalizeResponseLanguage(value) {
    const raw = String(value || "").trim(); const key = raw.toLowerCase();
    const aliases = { "සිංහල": "Sinhala", sinhala: "Sinhala", "தமிழ்": "Tamil", tamil: "Tamil", हिन्दी: "Hindi", hindi: "Hindi", বাংলা: "Bengali", bengali: "Bengali", اردو: "Urdu", urdu: "Urdu", नेपाली: "Nepali", nepali: "Nepali", العربية: "Arabic", arabic: "Arabic", 中文: "Chinese", chinese: "Chinese", 日本語: "Japanese", japanese: "Japanese", 한국어: "Korean", korean: "Korean" };
    return aliases[key] || raw.replace(/\s*\([^)]*\)\s*$/, "").trim() || "English";
  }
  // Shown only until the owner's name is known (ruxt.org download or first-run prompt).
  const OWNER_FALLBACK_NAME = "Friend";
  // Older builds shipped this as the default profile name for everyone.
  function ownerName() {
    const profile = state?.settings?.profile || {};
    const name = String(profile.personal?.preferredName || profile.preferredName || profile.personal?.fullName || profile.fullName || "").trim();
    return name || OWNER_FALLBACK_NAME;
  }
  function ownerFirstName() {
    return ownerName().split(/\s+/)[0] || OWNER_FALLBACK_NAME;
  }
  // Legacy alias used by older template strings — always resolve live from settings.
  const OWNER = { toString: () => ownerName(), valueOf: () => ownerName() };
  // Phase 1 safety boundary: the classic Fun Hub remains the default. Future
  // engines must opt in explicitly and must never rewrite older threads.
  // Fun Hub v2 makes the author boundary explicit. Historical posts remain
  // readable, but all newly-created Fun Hub actors must resolve to an active
  // installed agent before they can be persisted.
  const FUN_HUB_ENGINE_VERSION = 4;

  const defaultAgents = [];

  const defaultSettings = {
    profile: {
      fullName: "",
      preferredName: "",
      timezone: detectedWorkspaceLocale.timezone,
      language: "English",
      occupation: "",
      tone: "Warm, practical, direct",
      goals: "",
      personal: {
        title: "", firstName: "", middleName: "", lastName: "", suffix: "",
        fullName: "", preferredName: "", localScriptName: "", dateOfBirth: "",
        documentSex: "", genderIdentity: "", maritalStatus: "", nationality: "",
        birthCountry: "", birthPlace: ""
      },
      contact: {
        email: "", secondaryEmail: "", phoneCountryCode: "", mobile: "",
        alternativePhone: "", preferredContact: "email"
      },
      address: {
        line1: "", line2: "", city: "", region: "", postalCode: "", country: "",
        residenceSince: "", mailingSame: true, mailingLine1: "", mailingLine2: "",
        mailingCity: "", mailingRegion: "", mailingPostalCode: "", mailingCountry: "",
        previousAddresses: ""
      },
      identity: {
        passportNumber: "", passportCountry: "", passportType: "", passportIssueDate: "",
        passportExpiryDate: "", passportIssuePlace: "", nationalId: "", nationalIdCountry: "",
        nationalIdExpiry: "", driverLicence: "", driverLicenceCountry: "",
        driverLicenceExpiry: "", knownTravellerNumber: "", redressNumber: ""
      },
      travel: {
        homeAirport: "", preferredAirline: "", frequentFlyerNumber: "", cabinPreference: "",
        seatPreference: "", mealPreference: "", hotelPreference: "", assistance: "",
        insuranceProvider: "", insurancePolicy: ""
      },
      work: {
        occupation: "", jobTitle: "", employer: "", industry: "", employmentStartDate: "",
        workEmail: "", workPhone: "", employerAddress: "", annualIncome: "", incomeCurrency: "",
        taxId: "", educationLevel: "", institution: "", qualification: "", graduationYear: ""
      },
      family: {
        spouseName: "", spouseDateOfBirth: "", fatherName: "", motherName: "", dependants: ""
      },
      emergency: { name: "", relationship: "", phone: "", email: "", address: "" },
      billing: {
        payerName: "", paymentMethod: "", addressChoice: "residential", businessName: "",
        companyRegistration: "", vatNumber: "", invoiceEmail: "", website: ""
      },
      preferences: {
        timezone: detectedWorkspaceLocale.timezone,
        language: "English", otherLanguages: "", tone: "Warm, practical, direct",
        dateFormat: "", currency: detectedWorkspaceLocale.currency, goals: "", formNotes: ""
      },
      autofill: {
        enabled: false,
        requireReview: true,
        allowedSections: {
          personal: true, contact: true, address: true, identity: false, travel: false,
          work: false, family: false, emergency: false, billing: false, preferences: true
        },
        trustedAgentIds: []
      }
    },
    workspace: {
      defaultPage: "home",
      density: "comfortable",
      dateFormat: "friendly",
      timezone: detectedWorkspaceLocale.timezone,
      weekStarts: "monday",
      workspaceName: "My RuXt workspace",
      language: "English",
      removedAgentIds: [],
      organizationName: "",
      workspaceCountry: detectedWorkspaceLocale.country,
      workspaceDescription: "",
      workspaceCurrency: detectedWorkspaceLocale.currency,
      reduceMotion: false,
      highContrast: false,
      homeLayout: {
        showAgents: true,
        showRoom: true,
        showMessages: true,
        showThreads: true,
        showActivity: true,
        itemsLimit: 4
      },
      agentBehavior: {
        defaultAgent: "",
        defaultTaskMode: "run",
        autonomyLevel: "automatic",
        confirmAppLaunch: false,
        confirmExternalSubmit: false,
        allowParallelTasks: false,
        autoOpenOutputs: false,
        keepTaskSteps: true
      },
      collaboration: {
        messageFrequency: "normal",
        quietHoursStart: "",
        quietHoursEnd: "",
        ambientChat: true,
        autoForumThreads: true,
        teamExpansion: true,
        supervisorReviews: true,
        funHubMode: "classic",
        funHubSensitiveEvents: false,
        funHubCasualPrompts: false
      },
      dataPrivacy: {
        retentionDays: 0,
        saveChatHistory: true,
        saveAmbientMessages: true,
        includeProfileExport: false
      },
      accessibility: {
        textScale: 100,
        keyboardShortcuts: true,
        largeTargets: false
      }
    },
    tools: {
      preferredTool: "auto",
      defaultProvider: "auto",
      providerPriority: ["ollama", "lmstudio", "codex", "claude", "cursor", "antigravity", "gemini", "windsurf", "aider"],
      providerEnabled: { ollama: true, lmstudio: true, codex: true, claude: true, cursor: true, antigravity: true, gemini: true, windsurf: true, aider: true },
      ollamaEndpoint: "http://127.0.0.1:11434",
      lmStudioEndpoint: "http://127.0.0.1:1235/v1",
      chatModel: "",
      codingModel: "",
      roleRouting: { common: "auto", supervisor: "auto", teamLead: "auto", formAgent: "auto", reviewer: "auto", planner: "auto" },
      localOnly: false,
      allowCloudFallback: false,
      missingBehavior: "fallback",
      autoRefresh: true,
      allowLaunch: true,
      notes: ""
    },
    notifications: {
      messages: true,
      threads: true,
      decisions: true,
      tools: true,
      sound: true,
      soundProfile: "chime",
      soundVolume: 0.12,
      customSoundData: "",
      customSoundName: "",
      soundOnTaskComplete: true,
      soundOnTaskError: true,
      soundOnDecision: true,
      soundOnMessage: false,
      soundOnApproval: true,
      soundOnThread: false
    },
    theme: {
      activeId: "ruxt",
      preset: "ruxt",
      idea: "",
      logo: "./ruxt-logo.png",
      favicon: "./ruxt-logo.png",
      tagline: "Your local AI workspace",
      customAccent: "",
      agentAccents: {},
      library: [],
      vars: null,
      css: "",
      motion: "calm",
      treatment: {
        radius: "soft",
        cards: "flat",
        brand: "stamp",
        decorations: ["grain"]
      }
    },
    about: {
      title: "RuXt",
      description: "A local workspace for trusted AI agents, private profile autofill, and human-directed automation.",
      copyright: "© 2026 RuXt contributors. Open source under the MIT License.",
      license: "RuXt is open source under the MIT License. You may use, copy, change, share and sell the code. Keep the copyright and license notice in every copy. The license does not cover the RuXt name and logo. Third-party parts keep their own licenses.",
      idea: ""
    },
    localModels: { preferredRuntime: "ollama", autoDownload: false, localOnly: false, recommendedModel: "qwen3:1.7b" },
    integrations: { browser: true, files: true, office: true, calendar: false, email: false, rootFolder: "", requirePermission: true },
    security: { defaultProfileAccess: true, defaultAutofill: true, defaultSubmit: false, defaultCommands: true, emergencyStop: false, allowlist: "" },
    privacy: { secureKeys: true, redactSensitive: false, backupEnabled: false, backupFolder: "", retentionDays: 0 },
    automation: { enabled: true, pauseWhenLocked: true, pauseWhenIdle: false, retryFailed: true, maxRetries: 2 },
    diagnostics: { verboseLogs: false, retainLogsDays: 7 },
    onboarding: { complete: false, step: 1, provider: "" }
  };

  // Five built-in RuXt themes. Each one changes shape, motion, type and texture,
  // not just color. Their extra styling lives in themes-default.css, scoped by
  // body[data-theme-id]. The ids stay ruxt/light/dark/ocean/sand so saved
  // choices and the AI theme composer keep working.
  const themePresets = {
    ruxt: {
      label: "Grove",
      summary: "Calm forest greens, soft serif headings and cards that lift gently.",
      features: ["Serif headings", "Leaf focus glow", "Gentle card lift"],
      motion: "calm",
      treatment: { radius: "soft", cards: "lift", brand: "stamp", decorations: ["grain"] },
      vars: {
        "--bg": "#f1f4ee",
        "--surface": "#ffffff",
        "--ink": "#15211b",
        "--muted": "#5f6f66",
        "--line": "#dfe6dc",
        "--accent": "#1f5b43",
        "--accent-soft": "#e3efe7",
        "--ruxt": "#1f5b43",
        "--ruxt-soft": "#e3efe7",
        "--sidebar": "#13261d",
        "--sidebar-line": "#22392e",
        "--sidebar-text": "#e1ebe4",
        "--sidebar-muted": "#8fa898",
        "--sidebar-active": "#1f3a2e",
        "--sidebar-hover": "#1a3127"
      }
    },
    light: {
      label: "Paper Press",
      summary: "Editorial black ink on paper, sharp corners and a red-pencil accent.",
      features: ["Ink outlines", "Print shadows", "Ruled paper"],
      motion: "calm",
      treatment: { radius: "sharp", cards: "outline", brand: "plain", decorations: ["grid"] },
      vars: {
        "--bg": "#f8f6f1",
        "--surface": "#fffefb",
        "--ink": "#121212",
        "--muted": "#5e5a54",
        "--line": "#1d1d1d",
        "--accent": "#d1371f",
        "--accent-soft": "#fbe6e1",
        "--ruxt": "#d1371f",
        "--ruxt-soft": "#fbe6e1",
        "--sidebar": "#fffefb",
        "--sidebar-line": "#1d1d1d",
        "--sidebar-text": "#121212",
        "--sidebar-muted": "#6b665f",
        "--sidebar-active": "#121212",
        "--sidebar-hover": "#efebe3"
      }
    },
    dark: {
      label: "Neon Night",
      summary: "Deep night with cyan and magenta glow, a moving grid floor and glowing controls.",
      features: ["Neon glow", "Animated grid floor", "Scanlines"],
      motion: "pulse",
      treatment: { radius: "sharp", cards: "outline", brand: "glow", decorations: ["grid", "orbs"] },
      vars: {
        "--bg": "#090a14",
        "--surface": "#11132a",
        "--ink": "#e8ebff",
        "--muted": "#9095c6",
        "--line": "#262a55",
        "--accent": "#25e2ff",
        "--accent-soft": "#0d2a3c",
        "--ruxt": "#25e2ff",
        "--ruxt-soft": "#0d2a3c",
        "--sidebar": "#06070f",
        "--sidebar-line": "#1c1f40",
        "--sidebar-text": "#dfe3ff",
        "--sidebar-muted": "#7d82b8",
        "--sidebar-active": "#151838",
        "--sidebar-hover": "#10122b"
      }
    },
    ocean: {
      label: "Aurora Glass",
      summary: "Frosted glass panels floating on a slow aurora sky, with pill-shaped controls.",
      features: ["Frosted glass", "Moving aurora", "Pill controls"],
      motion: "drift",
      treatment: { radius: "pill", cards: "lift", brand: "glow", decorations: ["orbs"] },
      vars: {
        "--bg": "#e7eefb",
        "--surface": "#ffffff",
        "--ink": "#0f1f3a",
        "--muted": "#55678a",
        "--line": "#d3def2",
        "--accent": "#4a5cf0",
        "--accent-soft": "#e6e9ff",
        "--ruxt": "#4a5cf0",
        "--ruxt-soft": "#e6e9ff",
        "--sidebar": "#16224a",
        "--sidebar-line": "#2a3767",
        "--sidebar-text": "#e6ecff",
        "--sidebar-muted": "#9daad6",
        "--sidebar-active": "#26346a",
        "--sidebar-hover": "#1e2b5a"
      }
    },
    sand: {
      label: "Sunset Pop",
      summary: "Playful sunset colors, chunky outlines, hard shadows and buttons that press in.",
      features: ["Chunky outlines", "Press-in buttons", "Bouncy hover"],
      motion: "sweep",
      treatment: { radius: "soft", cards: "lift", brand: "stamp", decorations: ["ribbon"] },
      vars: {
        "--bg": "#fff1de",
        "--surface": "#fffaf1",
        "--ink": "#1e1206",
        "--muted": "#6d5640",
        "--line": "#1e1206",
        "--accent": "#f0531c",
        "--accent-soft": "#ffe0cc",
        "--ruxt": "#f0531c",
        "--ruxt-soft": "#ffe0cc",
        "--sidebar": "#ffc63d",
        "--sidebar-line": "#1e1206",
        "--sidebar-text": "#1e1206",
        "--sidebar-muted": "#5c4310",
        "--sidebar-active": "#1e1206",
        "--sidebar-hover": "#ffd36b"
      }
    }
  };

  const state = {
    agents: [...defaultAgents],
    messages: [],
    inboxOutbox: [],
    ruxtNotifications: [],
    ruxtInboxFilter: "all",
    updateManifest: null,
    threads: [],
    decisions: [],
    activity: [],
    greetedPairs: [],
    lastWorkByAgent: {},
    activeAgentTasks: {},
    agentProjects: {},
    workChatClaimed: {},
    pairMemory: {},
    recentMessagePhrases: {},
    recentForumPosts: {},
    recentFunEvents: {},
    recentFunCasualAt: 0,
    funAuthorHistory: [],
    funPendingReplies: [],
    funHubMetrics: {},
    funPendingEvents: [],
    pendingAgentReplies: [],
    forumSort: "hot",
    teamMilestonesDone: [],
    messageStyleSeed: 0,
    settings: JSON.parse(JSON.stringify(defaultSettings)),
    settingsTab: "workspace",
    customizeTab: "themes",
    activityFilter: "all",
    activitySearch: "",
    activityRange: "all",
    activityGroup: "none",
    activityShowSystem: true,
    activityLimit: 25,
    toolsSnapshot: [],
    toolsLatencyMs: 0,
    localProviders: [],
    gameSession: null,
    gameSetup: null,
    comparisonHistory: [],
    dualEphemeralAgents: [],
    dualAutoCloneSourceId: null,
    dualAutoClonePromise: null,
    selected: null,
    currentAgentProjectId: null,
    selectedMessageAgentId: null,
    selectedPeerId: null,
    forumHub: "work",
    selectedThreadId: null,
    previousPage: "home",
    busy: false,
    customAgentBusy: false,
    activeTaskId: null,
    eventSource: null,
    pendingUpload: null,
    pendingPackageFile: null,
    saveTimer: null,
    saveChain: Promise.resolve(),
    workspaceRevision: 0,
    workspaceLoaded: false,
    saveConflict: false,
    toolsTimer: null,
    updateTimer: null,
    author: null,
    page: "home",
    ready: false
  };
  // Lightweight read-only bridge for feature pages loaded after the app shell.
  // Planning uses this to render the current active-agent picker without duplicating workspace state.
  window.ruxtWorkspaceState = state;
  // Planning's roadmap "Ask <agent> to start" buttons hand a step to that agent.
  window.ruxtHandOff = (agentId, prompt) => homeHandOff(agentId, prompt);
  // Threads v2 (dist/threads-v2.js) renders the Threads page with these workspace helpers.
  window.ruxtThreadsApi = { state, saveState, castThreadVote, threadScore, threadHotScore, agentById, ownerFirstName, displayThreadTitle, displayThreadContext, forumSafeText, openAgent, queueCasualFunPrompt, toast };

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function pause(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
  function pick(lines) { return lines[Math.floor(Math.random() * lines.length)]; }
  function chance(percent) { return Math.random() * 100 < percent; }

  function normalizePhrase(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 160);
  }

  function recentPhrasesFor(agentId) {
    const id = String(agentId || "system");
    state.recentMessagePhrases = state.recentMessagePhrases || {};
    const memory = state.recentMessagePhrases[id] || [];
    const fromInbox = state.messages
      .filter((message) => message.fromId === id)
      .slice(-24)
      .map((message) => normalizePhrase(message.text));
    return new Set([...memory, ...fromInbox].filter(Boolean));
  }

  function rememberPhrase(agentId, text) {
    const id = String(agentId || "system");
    state.recentMessagePhrases = state.recentMessagePhrases || {};
    const list = state.recentMessagePhrases[id] || [];
    list.push(normalizePhrase(text));
    state.recentMessagePhrases[id] = list.slice(-36);
  }

  function pickFresh(agentOrId, lines) {
    const pool = (Array.isArray(lines) ? lines : []).filter(Boolean);
    if (!pool.length) return "";
    const id = typeof agentOrId === "string" ? agentOrId : (agentOrId?.id || "system");
    const recent = recentPhrasesFor(id);
    const unused = pool.filter((line) => !recent.has(normalizePhrase(line)));
    // If everything was used, prefer lines that aren't the exact last one.
    const last = [...recent].slice(-1)[0];
    const fallback = unused.length ? unused : pool.filter((line) => normalizePhrase(line) !== last);
    const chosen = pick(fallback.length ? fallback : pool);
    rememberPhrase(id, chosen);
    return chosen;
  }

  function replyDelayMs() {
    // Human-ish typing gaps: rare near-instant, often a beat, sometimes “away from desk.”
    if (chance(18)) return 400 + Math.floor(Math.random() * 1200);
    if (chance(62)) return 2200 + Math.floor(Math.random() * 7500);
    return 9000 + Math.floor(Math.random() * 16000);
  }

  function firstBeatDelayMs() {
    if (chance(40)) return 180 + Math.floor(Math.random() * 900);
    return 800 + Math.floor(Math.random() * 2400);
  }

  const INBOX_VIEWER = "user";

  function isMessageUnreadByUser(message) {
    if (!message) return false;
    const readBy = Array.isArray(message.readBy) ? message.readBy : [];
    return !readBy.includes(INBOX_VIEWER);
  }

  // Automatic welcomes and their canned replies are not conversation; leaving
  // them unread must not decide how much the agents talk.
  const AUTOMATIC_MESSAGE_KINDS = /^(introduction|introduction-reply|introduction-end|style-demo)$/;
  function userUnreadMessageCount() {
    return (state.messages || []).filter((message) => isMessageUnreadByUser(message) && !AUTOMATIC_MESSAGE_KINDS.test(String(message?.kind || ""))).length;
  }

  // Base rate is 50% of the old volume. Unread backlog cuts it further;
  // clearing reads lets the rate climb back toward that 50% baseline.
  function messageRateFactor() {
    const unread = userUnreadMessageCount();
    if (unread <= 0) return 0.5;
    // Any unread: another 25% cut → 0.375
    if (unread < 50) {
      const t = unread / 50;
      return 0.375 * (1 - t) + 0.12 * t;
    }
    if (unread < 250) {
      const t = (unread - 50) / 200;
      return 0.12 * (1 - t) + 0.02 * t;
    }
    return 0.015; // ~250+ unread: almost no agent chatter
  }

  function messageChance(basePercent) {
    return chance(Number(basePercent || 0) * messageRateFactor());
  }

  function peerSlotCount(maxPeers = 3) {
    const factor = messageRateFactor();
    if (factor <= 0.03) return messageChance(100) ? 1 : 0;
    const raw = maxPeers * factor;
    const base = Math.floor(raw);
    const extra = Math.random() < (raw - base) ? 1 : 0;
    return Math.max(0, Math.min(maxPeers, base + extra));
  }

  function shouldStartPeerMessaging() {
    const factor = messageRateFactor();
    const frequency = state.settings?.workspace?.collaboration?.messageFrequency || "normal";
    const collaboration = state.settings?.workspace?.collaboration || {};
    if (collaboration.ambientChat === false) return false;
    if (collaboration.quietHoursStart && collaboration.quietHoursEnd) {
      const current = new Intl.DateTimeFormat("en-GB", { timeZone: workspaceTimeZone(), hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
      const now = Number(current.replace(":", ""));
      const start = Number(String(collaboration.quietHoursStart).replace(":", ""));
      const end = Number(String(collaboration.quietHoursEnd).replace(":", ""));
      const quiet = start <= end ? now >= start && now < end : now >= start || now < end;
      if (quiet) return false;
    }
    if (frequency === "quiet") return false;
    if (factor <= 0.03) return messageChance(100);
    return messageChance(frequency === "lively" ? 140 : 100);
  }
  function firstName(agent) { return String(agent?.name || "there").trim().split(/\s+/)[0]; }
  function agentById(id) { return [...state.agents, ...(state.dualEphemeralAgents || [])].find((agent) => agent.id === id) || null; }
  function resolveFunAgent(value) {
    const id = typeof value === "string" ? value : value?.id;
    if (!id || id === "human" || id === "user" || id === "system") return null;
    const agent = agentById(id);
    return agent && isActiveColleague(agent) ? agent : null;
  }
  function funAgentIdentity(agent) {
    const resolved = resolveFunAgent(agent);
    return resolved ? { authorType: "agent", authorId: resolved.id, authorNameSnapshot: resolved.name || resolved.id } : null;
  }
  function shortDuty(agent) { return agent.displayRole || agent.role || agent.type || agent.desc || "helpful work"; }
  // The title people see: what the user typed as the agent's display role when adding the package,
  // else the package role. Matching and routing keep using agent.role (the package's specialty).
  function agentTitle(agent, fallback = "Agent") { return String(agent?.displayRole || agent?.role || agent?.type || "").trim() || fallback; }
  function slugify(value) { return String(value || "agent").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "agent"; }
  function forumSafeText(value) {
    let text = String(value || "");
    // Artifact citations are useful to the local chat/download surface, but are
    // implementation metadata and should never be copied into a public work post.
    text = text
      .replace(/:?codex-file-citation\{[^}]*\}/gi, " ")
      .replace(/\[[^\]]*\]\(<?\/?Users\/[^)>]+>?\)/gi, " ")
      .replace(/<[^>]*\/?outputs\/[^>]*>/gi, " ")
      .replace(/\(?\/?(?:Users\/|[^\s/]+\/)?[^\s]*(?:Dashboard\/)?outputs\/[^\s)]+\)?/gi, " ")
      .replace(/(?:artifact_kind|purpose|output_file|outputFile)\s*[=:]\s*[^,}\s]+/gi, " ")
      .replace(/\b(?:the )?agent did not finish within 5 minutes\. the task was stopped\.?(?: try a shorter request or use fix this on a smaller correction\.?)/gi, "The task timed out before completion.")
      .replace(/\s+/g, " ")
      .trim();
    // Keep the first occurrence of repeated sentences/phrases from a session
    // summary. This is intentionally scoped to future forum text only.
    const seen = new Set();
    const parts = text.split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
    const unique = parts.filter((part) => {
      const key = part.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return (unique.length ? unique.join(" ") : text).replace(/\s{2,}/g, " ").trim();
  }
  function cleanTaskPrompt(prompt) {
    let text = String(prompt || "").replace(/\r/g, "").trim();
    const userMarker = text.match(/(?:^|\n)\s*(?:User question|User request|User prompt)\s*:\s*([\s\S]*)/i);
    if (userMarker) text = userMarker[1];
    text = text.replace(/\n+\s*(?:Keep the answer|Do not reveal|Use exactly these short headings|Selected item metadata|Workflow intent|Previous [^:]+)(?:\s*:\s*)?[\s\S]*$/i, "");
    return text.replace(/\s+/g, " ").trim();
  }
  function simplifyTask(prompt) { return forumSafeText(cleanTaskPrompt(prompt)).slice(0, 180); }
  function simplifyResult(result) { return forumSafeText(result).slice(0, 220); }

  function displayActivityTitle(item) {
    const agent = item?.agentId ? agentById(item.agentId) : null;
    if (item?.type === "task" && /finished a task/i.test(String(item.title || ""))) return `${agent?.name || "Agent"} finished a task`;
    return forumSafeText(item?.title || "Activity");
  }

  function displayActivityDetail(item) {
    return item?.type === "task" ? simplifyTask(item.detail || "Task completed") : forumSafeText(item?.detail || "");
  }

  function displayThreadTitle(thread) {
    const raw = forumSafeText(thread?.title || "Work update");
    const prompt = simplifyTask(thread?.taskContext || "");
    if (/session summary|^You are .*RuXt agent|^You are File Steward/i.test(raw)) {
      const fallback = forumSafeText(thread?.body || "").replace(/\s+—\s+session summary$/i, "");
      const usablePrompt = /^You are .*RuXt agent/i.test(prompt) ? "" : prompt;
      const subject = workSubject(usablePrompt || fallback || "Mac storage task");
      const agent = agentById(thread?.authorId);
      return `${agent?.name || "Agent"} · ${subject}`;
    }
    return raw;
  }

  function displayThreadContext(thread) {
    const context = simplifyTask(thread?.taskContext || "");
    return /^You are .*RuXt agent/i.test(context) ? "" : context;
  }

  function toast(message) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.remove("show"), 2800);
  }

  // Settings → Customize → Sounds: the upload box, the "Uploaded sound" option and the note always agree.
  function renderSoundUploadState() {
    const n = state.settings?.notifications || {};
    const hasUpload = Boolean(n.customSoundData);
    const select = $("#setSoundProfile");
    if (select) {
      const option = select.querySelector('option[value="custom"]');
      if (option) { option.disabled = !hasUpload; option.textContent = hasUpload ? `Uploaded: ${n.customSoundName || "your sound"}` : "Uploaded sound (upload one first)"; }
      const wanted = n.soundProfile === "custom" && !hasUpload ? "chime" : (n.soundProfile || "chime");
      select.value = wanted;
    }
    $("#soundDropZone")?.classList.toggle("has-file", hasUpload);
    if ($("#soundUploadTitle")) $("#soundUploadTitle").textContent = hasUpload ? (n.customSoundName || "Your sound") : "Upload your own sound";
    if ($("#soundUploadHint")) $("#soundUploadHint").textContent = hasUpload ? "Saved in this workspace. Choose another file to replace it." : "Drop an audio file here, or choose one. MP3, WAV or M4A, up to 2 MB.";
    if ($("#soundUploadBtnLabel")) $("#soundUploadBtnLabel").textContent = hasUpload ? "Replace" : "Choose file";
    if ($("#soundSavedNote")) $("#soundSavedNote").textContent = hasUpload ? "Your sound is ready. Save to keep changes." : "No custom sound uploaded.";
    const clear = $("#clearCustomSoundBtn"); if (clear) clear.hidden = !hasUpload;
  }

  // Settings → Customize → Sounds → "Play a sound when": one place decides which events make a sound.
  const SOUND_EVENT_FLAGS = {
    taskComplete: ["soundOnTaskComplete", true],
    taskError: ["soundOnTaskError", true],
    decision: ["soundOnDecision", true],
    approval: ["soundOnApproval", true],
    message: ["soundOnMessage", false],
    thread: ["soundOnThread", false]
  };
  const SOUND_EVENT_MIN_GAP = { message: 20000, thread: 15000 };
  const soundEventLast = { any: 0 };
  function playEventSound(kind) {
    const [flag, fallback] = SOUND_EVENT_FLAGS[kind] || [];
    if (!flag) return false;
    const value = state.settings?.notifications?.[flag];
    if (!(value === undefined ? fallback : value === true)) return false;
    if (!state.workspaceLoaded) return false;
    const now = Date.now();
    if (now - soundEventLast.any < 4000) return false;
    if (now - (soundEventLast[kind] || 0) < (SOUND_EVENT_MIN_GAP[kind] || 0)) return false;
    soundEventLast.any = now; soundEventLast[kind] = now;
    completionSound();
    return true;
  }
  // A finished task that stops to ask the user to confirm, approve or submit counts as "Approval needed".
  function resultNeedsApproval(text) {
    const value = String(text || "").slice(-1600);
    return /\b(please (confirm|approve|review and (confirm|submit))|needs? your (approval|confirmation|go-ahead|ok)|waiting for your (approval|confirmation)|submit it yourself|ready for you to (submit|send|confirm|approve)|(do|shall|should) i (go ahead|proceed|submit|send)\b|let me know if (i should|you want me to) (proceed|submit|send))/i.test(value);
  }
  function playTaskFinishedSound(result) {
    if (resultNeedsApproval(result) && playEventSound("approval")) return;
    playEventSound("taskComplete");
  }

  function completionSound(options = {}) {
    if (!options.force && state.settings?.notifications?.sound === false) return;
    const collaboration = state.settings?.workspace?.collaboration || {};
    if (!options.force && collaboration.focusMode) return;
    const start = collaboration.quietHoursStart;
    const end = collaboration.quietHoursEnd;
    if (!options.force && start && end) {
      const now = new Date();
      const current = now.getHours() * 60 + now.getMinutes();
      const toMinutes = (value) => { const [h, m] = String(value).split(":").map(Number); return (h * 60) + (m || 0); };
      const from = toMinutes(start); const until = toMinutes(end);
      const quiet = from <= until ? current >= from && current < until : current >= from || current < until;
      if (quiet) return;
    }
    try {
      const settings = state.settings?.notifications || {};
      const volume = Math.max(0, Math.min(1, Number(settings.soundVolume ?? 0.12)));
      if (settings.soundProfile === "custom" && settings.customSoundData) {
        const audio = new Audio(settings.customSoundData);
        audio.volume = volume;
        audio.play().catch(() => {});
        return;
      }
      const C = window.AudioContext || window.webkitAudioContext;
      const c = new C();
      const profile = settings.soundProfile || "chime";
      const notes = profile === "sparkle" ? [880, 1175, 1480] : profile === "bell" ? [520, 780] : profile === "pulse" ? [620, 620] : [660, 880];
      notes.forEach((frequency, index) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = profile === "bell" ? "sine" : "triangle";
        o.frequency.value = frequency;
        g.gain.setValueAtTime(0.001, c.currentTime + index * 0.1);
        g.gain.exponentialRampToValueAtTime(Math.max(0.002, volume), c.currentTime + index * 0.1 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + index * 0.1 + (profile === "pulse" ? 0.13 : 0.28));
        o.connect(g); g.connect(c.destination);
        o.start(c.currentTime + index * 0.1); o.stop(c.currentTime + index * 0.1 + 0.32);
      });
    } catch (_) {}
  }

  function isValidTimeZone(value) {
    if (!value || typeof value !== "string") return false;
    try { new Intl.DateTimeFormat("en-US", { timeZone: value }); return true; } catch (_) { return false; }
  }

  function workspaceTimeZone() {
    // A mistyped time zone must never break the dashboard: fall back to the browser's zone.
    const candidates = [state.settings?.workspace?.timezone, state.settings?.profile?.preferences?.timezone];
    return candidates.find(isValidTimeZone) || Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  function attachTimeZoneSuggestions() {
    if (!$("#ruxtTimeZoneList") && typeof Intl.supportedValuesOf === "function") {
      const list = document.createElement("datalist");
      list.id = "ruxtTimeZoneList";
      list.innerHTML = Intl.supportedValuesOf("timeZone").map((zone) => `<option value="${zone}"></option>`).join("");
      document.body.appendChild(list);
    }
    ["#setWorkspaceTimezone", "#setTimezone"].forEach((selector) => { const input = $(selector); if (input) { input.setAttribute("list", "ruxtTimeZoneList"); input.setAttribute("autocomplete", "off"); } });
  }

  function timeZoneFieldError(selector) {
    const input = $(selector);
    const value = input?.value.trim() || "";
    if (!value || isValidTimeZone(value)) { input?.removeAttribute("aria-invalid"); return ""; }
    input.setAttribute("aria-invalid", "true");
    input.focus();
    return `“${value}” is not a time zone. Pick one from the list, such as Asia/Colombo.`;
  }

  function formatWorkspaceDateTime(timestamp, options = {}) {
    if (!Number.isFinite(Number(timestamp)) || Number(timestamp) < 1e12) return "Earlier";
    const date = new Date(timestamp || Date.now());
    const format = state.settings?.workspace?.dateFormat || "friendly";
    const timeZone = workspaceTimeZone();
    if (format === "iso") {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
      const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
      return `${value.year}-${value.month}-${value.day} ${value.hour}:${value.minute}`;
    }
    const locale = format === "us" ? "en-US" : format === "uk" ? "en-GB" : undefined;
    const config = options.dateOnly
      ? { timeZone, weekday: options.weekday ? "short" : undefined, year: "numeric", month: "short", day: "numeric" }
      : { timeZone, dateStyle: "medium", timeStyle: "short" };
    return new Intl.DateTimeFormat(locale, config).format(date);
  }

  function timeAgo(timestamp) {
    if (!Number.isFinite(Number(timestamp)) || Number(timestamp) < 1e12) return "earlier";
    const format = state.settings?.workspace?.dateFormat || "friendly";
    if (format !== "friendly") return formatWorkspaceDateTime(timestamp);
    const seconds = Math.max(0, Math.floor((Date.now() - Number(timestamp || Date.now())) / 1000));
    if (seconds < 45) return "just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
  }

  function sanitizeAgentText(text) {
    return String(text || "")
      .replace(/\bOrbit(?:’s|'s)?\b/gi, "RuXt")
      .replace(/localhost:\s*1234/gi, "")
      .replace(/port\s*1234/gi, "")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim() || "Work complete.";
  }

  function dutyPhrase(agent) {
    const duty = shortDuty(agent).toLowerCase().replace(/\.$/, "");
    if (/spreadsheet|numbers|table|workbook/.test(duty)) return pick(["Numbers sheets", "spreadsheets", "tables and workbooks"]);
    if (/writ|draft|copy|edit/.test(duty)) return pick(["writing", "drafts", "clear copy"]);
    if (/research|search|find|tax/.test(duty)) return pick(["research", "looking things up"]);
    if (/file|organiz/.test(duty)) return "file organizing";
    if (/calendar|plan|schedule|meeting/.test(duty)) return pick(["planning", "schedules", "meeting notes"]);
    return duty || `whatever ${ownerFirstName()} needs`;
  }

  // Same defaults as the server. "Submit externally" starts off: agents prepare, the user submits.
  const DEFAULT_AGENT_PERMISSIONS = { useProfile: true, autofill: true, submit: false, runCommands: true };
  // Settings → Permissions & Safety: what a newly added agent may do until the user changes it.
  function newAgentPermissions() {
    const security = state.settings?.security || {};
    return {
      useProfile: security.defaultProfileAccess !== false,
      autofill: security.defaultAutofill !== false,
      submit: security.defaultSubmit === true,
      runCommands: security.defaultCommands !== false
    };
  }
  const TASK_CAPABLE_SERVERS = ["codex", "claude", "cursor", "gemini", "aider"];

  function agentTaskRouting(agent) {
    const server = String(agent?.aiServer || "auto");
    const model = String(agent?.model || "").trim();
    return { provider: server !== "auto" ? server : (state.settings?.tools?.defaultProvider || "auto"), model: server !== "auto" && model && model !== "auto" ? model : null };
  }

  function sanitizeAgentForSave(agent) {
    if (!agent || typeof agent !== "object") return agent;
    const copy = { ...agent };
    delete copy.personaText;
    delete copy.files;
    delete copy.apiKey;
    if (typeof copy.image === "string" && copy.image.startsWith("data:") && copy.image.length > 4000 && copy.allowEmbeddedImage !== true) copy.image = "";
    delete copy.allowEmbeddedImage;
    return copy;
  }

  function isAmbientMessage(message) {
    return /^(ambient|hallway|peer-chat|team-expand|team-expand-reply|style-demo|fun)/i.test(String(message?.kind || ""));
  }

  function workspaceRetentionCutoff() {
    const days = Number(state.settings?.workspace?.dataPrivacy?.retentionDays || 0);
    return days > 0 ? Date.now() - days * 86400000 : 0;
  }

  function workspacePayload() {
    const privacy = state.settings?.workspace?.dataPrivacy || {};
    const cutoff = workspaceRetentionCutoff();
    const keep = (item) => !cutoff || Number(item?.createdAt || item?.updatedAt || 0) >= cutoff;
    const messages = (state.messages || []).filter((message) => (privacy.saveAmbientMessages !== false || !isAmbientMessage(message)) && keep(message));
    return {
      agents: state.agents.map(sanitizeAgentForSave),
      messages,
      threads: (state.threads || []).filter(keep),
      decisions: state.decisions,
      activity: state.activity.filter(keep).slice(0, 100),
      greetedPairs: state.greetedPairs,
      lastWorkByAgent: state.lastWorkByAgent,
      activeAgentTasks: state.activeAgentTasks && typeof state.activeAgentTasks === "object" ? state.activeAgentTasks : {},
      agentProjects: state.agentProjects && typeof state.agentProjects === "object" ? state.agentProjects : {},
      workChatClaimed: state.workChatClaimed && typeof state.workChatClaimed === "object" ? state.workChatClaimed : {},
      pairMemory: state.pairMemory && typeof state.pairMemory === "object" ? state.pairMemory : {},
      teamMilestonesDone: Array.isArray(state.teamMilestonesDone) ? state.teamMilestonesDone : [],
      recentForumPosts: state.recentForumPosts || {},
      recentFunEvents: state.recentFunEvents || {},
      recentFunCasualAt: Number(state.recentFunCasualAt || 0),
      funAuthorHistory: Array.isArray(state.funAuthorHistory) ? state.funAuthorHistory.slice(-40) : [],
      funPendingReplies: Array.isArray(state.funPendingReplies) ? state.funPendingReplies.slice(-200) : [],
      funHubMetrics: state.funHubMetrics && typeof state.funHubMetrics === "object" ? state.funHubMetrics : {},
      funPendingEvents: Array.isArray(state.funPendingEvents) ? state.funPendingEvents.slice(-20) : [],
      settings: state.settings,
      messageStyleSeed: state.messageStyleSeed || 0
    };
  }

  function mergePlain(base, saved) {
    const next = { ...(base || {}) };
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return next;
    Object.entries(saved).forEach(([key, value]) => {
      if (value && typeof value === "object" && !Array.isArray(value) && base?.[key] && typeof base[key] === "object" && !Array.isArray(base[key])) {
        next[key] = mergePlain(base[key], value);
      } else {
        next[key] = value;
      }
    });
    return next;
  }

  function mergeSettings(saved) {
    const next = JSON.parse(JSON.stringify(defaultSettings));
    if (!saved || typeof saved !== "object") return next;
    Object.keys(next).forEach((key) => {
      if (saved[key] && typeof saved[key] === "object") next[key] = mergePlain(next[key], saved[key]);
    });
    // Workspaces saved with the earlier default wording pick up the current notice.
    if (/^© 2026 [^.]+\. RuXt is (copyrighted|free to use and change, not to sell)\.$/.test(next.about.copyright) || next.about.copyright === "© 2026 RuXt contributors. Free to use and change, not to sell.") next.about.copyright = defaultSettings.about.copyright;
    if (next.about.license === "You may download, customize, brand, and use RuXt for personal or internal work. You may not sell, resell, sublicense, or redistribute RuXt as your own product." || next.about.license.startsWith("The RuXt source code is open. You may use, copy, change, rebrand and share it free of charge. You may not sell")) next.about.license = defaultSettings.about.license;
    // Keep old workspaces compatible with the expanded nested profile.
    const profile = next.profile;
    const oldProfile = saved.profile || {};
    if (!oldProfile.personal?.fullName) profile.personal.fullName = profile.fullName || "";
    if (!oldProfile.personal?.preferredName) profile.personal.preferredName = profile.preferredName || "";
    if (!oldProfile.work?.occupation) profile.work.occupation = profile.occupation || "";
    if (!oldProfile.preferences?.timezone) profile.preferences.timezone = profile.timezone || "";
    if (!oldProfile.preferences?.language) profile.preferences.language = profile.language || "";
    if (!oldProfile.preferences?.tone) profile.preferences.tone = profile.tone || "";
    if (!oldProfile.preferences?.goals) profile.preferences.goals = profile.goals || "";
    if (!Array.isArray(next.theme.library)) next.theme.library = [];
    if (!next.theme.activeId) next.theme.activeId = next.theme.preset || "ruxt";
    if (!next.theme.logo) next.theme.logo = "./ruxt-logo.png";
    return next;
  }

  function builtinThemeEntries() {
    return Object.entries(themePresets).map(([id, preset]) => ({
      id,
      name: preset.label,
      summary: preset.summary || "Built-in RuXt theme",
      features: Array.isArray(preset.features) ? [...preset.features] : [],
      idea: "",
      source: "builtin",
      createdAt: 0,
      vars: { ...preset.vars },
      css: "",
      motion: preset.motion || "calm",
      treatment: JSON.parse(JSON.stringify(preset.treatment || { radius: "soft", cards: "flat", brand: "plain", decorations: ["grain"] })),
      builtin: true,
      logo: null
    }));
  }

  function themeLibrary() {
    const custom = Array.isArray(state.settings.theme?.library) ? state.settings.theme.library : [];
    const byId = new Map();
    builtinThemeEntries().forEach((theme) => byId.set(theme.id, theme));
    custom.forEach((theme) => {
      if (!theme?.id) return;
      byId.set(theme.id, { ...theme, builtin: false });
    });
    return [...byId.values()].sort((a, b) => {
      if (a.builtin && !b.builtin) return -1;
      if (!a.builtin && b.builtin) return 1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function findTheme(id) {
    return themeLibrary().find((theme) => theme.id === id) || themeLibrary().find((theme) => theme.id === "ruxt");
  }

  // The default RuXt identity: the full "ruxt" lockup in the sidebar, the square R mark everywhere a small logo or favicon shows.
  const RUXT_MARK = "./ruxt-mark.png";
  const RUXT_FAVICON = "./ruxt-favicon.png";
  function isDefaultRuxtLogo(src) { return !src || src === "./ruxt-logo.png" || src === RUXT_MARK || src === RUXT_FAVICON; }
  function brandMarkSrc(src) { return isDefaultRuxtLogo(src) ? RUXT_MARK : src; }

  function applyWorkspaceLogo(logoUrl) {
    const src = logoUrl || state.settings.theme?.logo || "./ruxt-logo.png";
    $$(".ruxt-lockup").forEach((img) => {
      if (img) img.src = src === RUXT_MARK || src === RUXT_FAVICON ? "./ruxt-logo.png" : src;
    });
    const themePreview = $("#themeLogoPreview");
    if (themePreview) themePreview.src = brandMarkSrc(src);
  }

  async function saveState(immediate = false) {
    const run = async () => {
      if (!state.workspaceLoaded) throw Error('Workspace has not loaded. Refresh before saving.');
      const content = JSON.stringify(workspacePayload());
      // Nothing changed since the last successful save: skip the 700KB round trip.
      if (content === state.lastSavedContent && !state.saveConflict) return { unchanged: true, revision: state.workspaceRevision };
      const post = () => fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: content.slice(0, -1) + `,"revision":${Number(state.workspaceRevision) || 0}}`
      });
      let response = await post();
      if (response.status === 403) { await fetch("/", { cache: "no-store" }); response = await post(); }
      const payload = await response.json().catch(() => ({}));
      if (response.status === 409) {
        state.saveConflict = true;
        toast("Workspace changed elsewhere. Reload before saving again.");
        throw Error('Workspace changed elsewhere. Reload before saving again.');
      }
      if (!response.ok || payload.error) throw Error(payload.error || "Could not save to the database.");
      state.workspaceRevision = Number(payload.revision || state.workspaceRevision + 1);
      state.saveConflict = false;
      state.lastSavedContent = content;
      return payload;
    };
    clearTimeout(state.saveTimer);
    const enqueue = () => { state.saveChain = state.saveChain.catch(() => null).then(run); return state.saveChain; };
    // Every caller waiting on a debounced save is settled by the one save that finally runs.
    const waiting = state.saveWaiters || (state.saveWaiters = []);
    const flush = () => { const list = waiting.splice(0); return enqueue().then((r) => { list.forEach((fn) => fn(r)); return r; }, (e) => { list.forEach((fn) => fn(null)); throw e; }); };
    if (immediate) return flush();
    return new Promise((resolve) => { waiting.push(resolve); state.saveTimer = setTimeout(() => { flush().catch(() => null); }, 600); });
  }

  // Adding an agent on purpose (import, clone) lifts an earlier removal of the same id.
  function forgetAgentRemoval(id) {
    const list = state.settings.workspace?.removedAgentIds;
    if (Array.isArray(list) && list.includes(id)) state.settings.workspace.removedAgentIds = list.filter((item) => item !== id);
  }

  function ensureDemoAgents() {
    let changed = false;
    defaultAgents.forEach((seed) => {
      if (state.settings.workspace?.removedAgentIds?.includes(seed.id)) return;
      if (state.agents.some((agent) => agent.id === seed.id || agent.name.toLowerCase() === seed.name.toLowerCase())) return;
      state.agents.push({ ...seed, protected: true, connectedAt: Date.now() });
      changed = true;
    });
    return changed;
  }

  async function syncInstalledAgentInterfaces() {
    try {
      const payload = await (await fetch("/api/installed-agents")).json();
      const installed = Array.isArray(payload.agents) ? payload.agents : [];
      let changed = false;
      const newcomers = [];
      // An agent the user removed keeps its folder on disk; don't bring it back on reload.
      const removed = new Set(state.settings.workspace?.removedAgentIds || []);
      installed.forEach((agent) => {
        if (removed.has(agent.id) && !state.agents.some((item) => item.id === agent.id)) return;
        // Package identity is its stable id, not its display name. Clones may
        // intentionally share a persona/name while owning separate workspaces.
        const existing = state.agents.find((item) => item.id === agent.id
          || (agent.installationId && item.installationId === agent.installationId));
        if (existing) {
          let touched = false;
          if (agent.uiEntry && existing.uiEntry !== agent.uiEntry) {
            existing.ui = agent.ui || existing.ui;
            existing.uiEntry = agent.uiEntry;
            existing.uiType = agent.uiType || existing.uiType;
            existing.workspacePath = agent.workspacePath || existing.workspacePath;
            touched = true;
          }
          if (agent.messaging && JSON.stringify(existing.messaging || null) !== JSON.stringify(agent.messaging)) {
            existing.messaging = agent.messaging;
            touched = true;
          }
          if (typeof agent.supervisor === "boolean" && existing.supervisor !== agent.supervisor) {
            existing.supervisor = agent.supervisor;
            touched = true;
          }
          if (typeof agent.allowSupervisors === "boolean" && existing.allowSupervisors !== agent.allowSupervisors) {
            existing.allowSupervisors = agent.allowSupervisors;
            touched = true;
          }
          if (agent.colleagueStatus && existing.colleagueStatus !== agent.colleagueStatus) {
            existing.colleagueStatus = agent.colleagueStatus;
            touched = true;
          }
          if (touched) changed = true;
          return;
        }
        const joined = { ...agent, permissions: agent.permissions && Object.keys(agent.permissions).length ? agent.permissions : newAgentPermissions(), connectedAt: Date.now(), onboarded: true, colleagueStatus: agent.colleagueStatus || "active" };
        state.agents.push(joined);
        newcomers.push(joined);
        changed = true;
      });
      for (const agent of newcomers) {
        const previous = state.agents.filter((item) => item.id !== agent.id);
        if (previous.length) await introductionSequence(agent, previous, { quiet: true });
      }
      if (newcomers.length) await maybeAnnounceTeamExpansion({ quiet: true }).catch(() => 0);
      return changed;
    } catch (_) {
      return false;
    }
  }

  async function loadWorkspace() {
    try {
      const response = await fetch("/api/workspace", { cache: "no-store" });
      if (!response.ok) throw Error(`Workspace returned ${response.status}`);
      const data = await response.json();
      if (!Array.isArray(data.messages) || !Array.isArray(data.threads) || !data.settings || typeof data.settings !== "object") throw Error("Workspace response is incomplete");
      state.workspaceLoaded = true;
      // Live updates from RuXt (task progress, installs, Control Center changes) from the start.
      setTimeout(ensureEventStream, 0);
      if (Array.isArray(data.agents)) state.agents = data.agents;
      else state.agents = [...defaultAgents];
      state.agents.forEach((agent) => { if (defaultAgents.some((seed) => seed.id === agent.id)) agent.protected = true; });
      state.messages = Array.isArray(data.messages) ? data.messages : [];
      state.threads = Array.isArray(data.threads)
        ? data.threads.map((thread) => ({ ...thread, hub: thread.hub || "work", votes: thread.votes || { up: 0, down: 0 }, quality: thread.quality || null }))
        : [];
      state.decisions = Array.isArray(data.decisions) ? data.decisions : [];
      state.activity = Array.isArray(data.activity) ? data.activity : [];
      state.greetedPairs = Array.isArray(data.greetedPairs) ? data.greetedPairs : [];
      state.lastWorkByAgent = data.lastWorkByAgent && typeof data.lastWorkByAgent === "object" ? data.lastWorkByAgent : {};
      state.activeAgentTasks = data.activeAgentTasks && typeof data.activeAgentTasks === "object" ? data.activeAgentTasks : {};
      state.agentProjects = data.agentProjects && typeof data.agentProjects === "object" ? data.agentProjects : {};
      state.workChatClaimed = data.workChatClaimed && typeof data.workChatClaimed === "object" ? data.workChatClaimed : {};
      state.pairMemory = data.pairMemory && typeof data.pairMemory === "object" ? data.pairMemory : {};
      state.teamMilestonesDone = Array.isArray(data.teamMilestonesDone) ? data.teamMilestonesDone : [];
      state.settings = mergeSettings(data.settings);
      state.workspaceRevision = Number(data.revision || 0);
      const storedLanguage = data.settings?.workspace?.language || data.settings?.profile?.preferences?.language || data.settings?.profile?.language;
      if (storedLanguage) state.settings.workspace.language = normalizeResponseLanguage(storedLanguage);
      state.messageStyleSeed = Number(data.messageStyleSeed || 0);
      state.recentForumPosts = data.recentForumPosts && typeof data.recentForumPosts === "object" ? data.recentForumPosts : {};
      state.recentFunEvents = data.recentFunEvents && typeof data.recentFunEvents === "object" ? data.recentFunEvents : {};
      state.recentFunCasualAt = Number(data.recentFunCasualAt || 0);
      state.funAuthorHistory = Array.isArray(data.funAuthorHistory) ? data.funAuthorHistory.filter(Boolean).slice(-40) : [];
      state.funPendingReplies = Array.isArray(data.funPendingReplies) ? data.funPendingReplies.filter((item) => item && item.threadId && item.text && resolveFunAgent(item.authorId)).slice(-200) : [];
      state.funHubMetrics = data.funHubMetrics && typeof data.funHubMetrics === "object" ? data.funHubMetrics : {};
      state.funPendingEvents = Array.isArray(data.funPendingEvents) ? data.funPendingEvents.filter((item) => item && item.eventId && item.title).slice(-20) : [];
      state.comparisonHistory = Array.isArray(data.comparisonHistory) ? data.comparisonHistory : [];
    } catch (_) {
      state.workspaceLoaded = false;
      state.agents = [...defaultAgents];
      state.settings = mergeSettings(null);
      state.workChatClaimed = {};
      state.activeAgentTasks = {};
      state.agentProjects = {};
      state.pairMemory = {};
      state.teamMilestonesDone = [];
      state.recentFunEvents = {};
      state.recentFunCasualAt = 0;
      state.funAuthorHistory = [];
      state.funPendingReplies = [];
      state.funHubMetrics = {};
      state.funPendingEvents = [];
      state.messageStyleSeed = 0;
      state.comparisonHistory = [];
    }
    if (!state.workspaceLoaded) { toast("Could not load workspace. Refresh to restore your messages and posts."); return; }
    const seeded = ensureDemoAgents();
    const synced = await syncInstalledAgentInterfaces();
    const beforeSeeds = `${state.threads.length}:${state.decisions.length}`;
    ensureCommunitySeeds();
    const styleSeeded = ensureFunnyMessageStyleSeed();
    const afterSeeds = `${state.threads.length}:${state.decisions.length}`;
    applyWorkspacePreferences();
    applyThemeFromSettings();
    if (seeded || synced || styleSeeded || beforeSeeds !== afterSeeds) await saveState(true).catch(() => {});
    resumePendingFunReplies();
    resumePendingFunEvents();
    updateFunHubMetrics();
    state.ready = true;
    setTimeout(() => repairRecentFunHubFallbacks().catch(() => {}), 800);
  }

  function addActivity(title, detail, meta = {}) {
    if (meta.taskId && /finished a task/i.test(String(title || "")) && (state.activity || []).some((item) => item?.taskId === meta.taskId && /finished a task/i.test(String(item.title || "")))) return;
    const type = meta.type || (/task|finished|started|failed|completed/i.test(title) ? "task" : /agent|joined|updated|removed/i.test(title) ? "agent" : /decision/i.test(title) ? "decision" : /settings|workspace|profile|theme|export|import/i.test(title) ? "settings" : "system");
    state.activity.unshift({ id: crypto.randomUUID(), title, detail, type, agentId: meta.agentId || null, taskId: meta.taskId || null, threadId: meta.threadId || null, createdAt: Date.now() });
    state.activity = state.activity.slice(0, 100);
    if (meta.fun !== false) queueFunActivityThread(title, detail, meta);
  }

  function funEventCanonicalKey(type, { target = null, subject = "", titleHint = "", themeId = "" } = {}) {
    const clean = (value) => forumTokens(String(value || "")).slice(0, 12).join("-") || "general";
    return `${String(type || "event").toLowerCase()}:${themeId || target?.id || clean(subject || titleHint)}`;
  }

  function chooseFunAgent(excludeId = null) {
    const pool = activeColleagues().filter((agent) => !isSupervisorAgent(agent) && agent.id !== excludeId);
    if (!pool.length) return activeColleagues().find((agent) => agent.id !== excludeId) || null;
    const recentAuthors = [
      ...(Array.isArray(state.funAuthorHistory) ? state.funAuthorHistory.slice(-6).reverse() : []),
      ...state.threads.filter((thread) => (thread.hub || "work") === "fun").slice(0, 6).map((thread) => thread.authorId)
    ];
    const counts = recentAuthors.reduce((map, id) => { map[id] = (map[id] || 0) + 1; return map; }, {});
    const balanced = pool.filter((agent) => (counts[agent.id] || 0) < 2);
    const fresh = (balanced.length ? balanced : pool).filter((agent) => !recentAuthors.slice(0, 3).includes(agent.id));
    const chosen = pick(fresh.length ? fresh : (balanced.length ? balanced : pool));
    if (chosen) {
      state.funAuthorHistory = [...(Array.isArray(state.funAuthorHistory) ? state.funAuthorHistory : []), chosen.id].slice(-40);
    }
    return chosen;
  }

  function funPostTitle(type, context = {}) {
    const label = type === "new-agent" ? `Welcome, ${context.targetName}`
      : type === "team-expansion" ? `Room for ${context.milestone}`
      : type === "theme-change" || type === "workspace-event" ? context.titleHint || context.subject
      : context.subject || context.targetName;
    const words = forumSafeText(label || "Around the room").trim().split(/\s+/).slice(0, 9).join(" ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  }

  function funEventHasSignal(title, detail) {
    const text = `${title || ""} ${detail || ""}`.replace(/\s+/g, " ").trim();
    if (!text) return false;
    if (/settings saved|atmosphere applied|monitor refreshed|page loaded|local health check|test connection/i.test(text)) return false;
    return /rated Agent vs Agent|game|theme|joined|new agent|team expansion/i.test(text);
  }

  function funHubSensitiveEventsEnabled() {
    return state.settings?.workspace?.collaboration?.funHubSensitiveEvents === true;
  }

  function funEventTypeAllowed(type) {
    if (funHubSensitiveEventsEnabled()) return true;
    return !["suspended", "removed"].includes(String(type || "").toLowerCase());
  }

  function scheduleFunActivityEvent(event) {
    if (!event?.eventId || !event.title) return;
    state.funPendingEvents = (Array.isArray(state.funPendingEvents) ? state.funPendingEvents : []).filter((item) => item.eventId !== event.eventId);
    state.funPendingEvents.push({ ...event, dueAt: Number(event.dueAt || Date.now()) });
    state.funPendingEvents = state.funPendingEvents.slice(-20);
    saveState();
    const delay = Math.max(0, Number(event.dueAt || Date.now()) - Date.now());
    setTimeout(() => {
      const pending = state.funPendingEvents.find((item) => item.eventId === event.eventId);
      if (!pending) return;
      state.funPendingEvents = state.funPendingEvents.filter((item) => item !== pending);
      saveState();
      const author = chooseFunAgent() || agentById(pending.agentId);
      if (!author) return;
      const pool = activeColleagues().filter((item) => item.id !== author.id && !isSupervisorAgent(item));
      const peer = pick(pool.length ? pool : activeColleagues().filter((item) => item.id !== author.id)) || null;
      createFunEventThread({ type: "workspace-event", narrator: author, peer, subject: pending.title, eventId: pending.eventId, opening: pending.opening, question: pending.question, titleHint: pending.title }).catch(() => {});
    }, delay);
  }

  function resumePendingFunEvents() {
    (Array.isArray(state.funPendingEvents) ? [...state.funPendingEvents] : []).forEach((item) => scheduleFunActivityEvent(item));
  }

  function queueFunActivityThread(title, detail, meta = {}) {
    const text = `${title} ${detail}`;
    const patterns = [/rated Agent vs Agent/i, /game/i, /theme/i, /joined|new agent/i, /team expansion/i];
    if (!patterns.some((pattern) => pattern.test(text)) || !funEventHasSignal(title, detail)) return;
    const author = chooseFunAgent() || agentById(meta.agentId);
    if (!author) return;
    const eventId = `${title}:${meta.taskId || detail}`;
    const signal = simplifyTask(detail) || simplifyTask(title) || "something unexpectedly useful";
    const opening = pickFresh(author, [
      `I spotted ${signal} and gave it the kind of sideways look usually reserved for mystery snacks. The useful part is real, though.`,
      `I noticed ${signal}. No ceremony, just a small ripple through the room and a reason to keep the good habit.`,
      `I have a note on ${signal}: the workspace quietly learned something while everyone was looking elsewhere.`
    ]);
    const question = /rated Agent vs Agent/i.test(title)
      ? `Which part of the losing approach is still worth keeping?`
      : /cloned/i.test(title)
        ? `What should the clean-memory copy avoid inheriting?`
        : /Decision recorded/i.test(title)
          ? `Did the decision make the next step clearer?`
          : /backup/i.test(title)
            ? `What future panic did this backup quietly prevent?`
            : /AI Servers (came online|went offline)/i.test(title)
              ? `Which task should move to the available routing next?`
          : /task failed/i.test(title)
            ? `What small check would prevent the next repeat?`
            : `What is the human-sized takeaway from this workspace event?`;
    scheduleFunActivityEvent({ eventId, title, agentId: author.id, opening, question, dueAt: Date.now() + 1400 + Math.floor(Math.random() * 3200) });
  }

  function pairKey(a, b) { return [a, b].sort().join("::"); }

  function pairMemoryFor(a, b) {
    const key = pairKey(a?.id || a, b?.id || b);
    state.pairMemory = state.pairMemory && typeof state.pairMemory === "object" ? state.pairMemory : {};
    if (!state.pairMemory[key] || typeof state.pairMemory[key] !== "object") {
      state.pairMemory[key] = { exchanges: 0, kinds: [], topics: [], lastAt: 0, knewRoles: false, supervisorJokeAt: 0 };
    }
    if (!Array.isArray(state.pairMemory[key].topics)) state.pairMemory[key].topics = [];
    if (!Array.isArray(state.pairMemory[key].kinds)) state.pairMemory[key].kinds = [];
    return state.pairMemory[key];
  }

  function pairIsFamiliar(a, b) {
    if (!a || !b) return false;
    const mem = pairMemoryFor(a, b);
    if (mem.exchanges >= 1 || mem.knewRoles) return true;
    return state.greetedPairs.includes(pairKey(a.id, b.id));
  }

  function topicKeyFromText(text) {
    const tokens = forumTokens(text).slice(0, 5);
    if (tokens.length) return tokens.join("-");
    return normalizePhrase(text).slice(0, 48);
  }

  function workTopicKey(agent) {
    const entry = agentWorkEntry(agent);
    if (!entry) return "";
    return topicKeyFromText(`${entry.prompt || ""} ${entry.result || ""}`);
  }

  function pairRecentlyTalkedTopic(a, b, topicKey, withinMs = 3 * 60 * 60 * 1000) {
    if (!topicKey) return false;
    const mem = pairMemoryFor(a, b);
    const now = Date.now();
    return (mem.topics || []).some((item) => item && item.key === topicKey && now - Number(item.at || 0) < withinMs);
  }

  function notePairTopic(a, b, topicKey) {
    if (!a || !b || !topicKey) return;
    const mem = pairMemoryFor(a, b);
    const next = { key: String(topicKey), at: Date.now() };
    mem.topics = [...(mem.topics || []).filter((item) => item && item.key !== next.key), next].slice(-14);
  }

  function notePairExchange(a, b, kind = "chat", topicKey = "") {
    if (!a || !b) return;
    const mem = pairMemoryFor(a, b);
    mem.exchanges = Number(mem.exchanges || 0) + 1;
    mem.lastAt = Date.now();
    mem.kinds = [...(Array.isArray(mem.kinds) ? mem.kinds : []), String(kind || "chat")].slice(-16);
    if (/role/i.test(kind)) mem.knewRoles = true;
    if (/supervisor/i.test(kind)) mem.supervisorJokeAt = Date.now();
    if (topicKey) notePairTopic(a, b, topicKey);
  }

  function canJokeSupervisor(a, b) {
    if (!a || !b) return false;
    if (!assignedSupervisorFor(a) && !assignedSupervisorFor(b)) return false;
    const mem = pairMemoryFor(a, b);
    if (!mem.supervisorJokeAt) return true;
    return Date.now() - Number(mem.supervisorJokeAt || 0) > 45 * 60 * 1000;
  }

  function replyArcChance() {
    return true;
  }

  function isColleagueDirectMessage(message) {
    if (!message?.toIds?.length || message.toIds.length !== 1) return false;
    if (!agentById(message.fromId) || !agentById(message.toIds[0])) return false;
    const kind = String(message.kind || "direct");
    if (/^(user|system|task)/i.test(kind)) return false;
    return true;
  }

  function messageExpectsReply(message) {
    const kind = String(message.kind || "");
    if (/-reply$/i.test(kind) || /-end$/i.test(kind)) return false;
    if (/^fun-|^style-/i.test(kind)) return false;
    return isColleagueDirectMessage(message);
  }

  function composeDeferredAgentReply(recipient, sender, incomingKind = "") {
    if (!recipient || !sender) return "";
    if (/introduction/i.test(incomingKind)) return friendlyReply(recipient, sender);
    if (isSupervisorAgent(sender)) return supervisorCasualReply(sender, recipient);
    if (isSupervisorAgent(recipient)) return supervisorCasualNote(sender, recipient);
    return pairIsFamiliar(recipient, sender)
      ? (peerReplyCheckIn(recipient, sender) || peerReplyWhatsNew(recipient, sender) || peerReplyAboutSelf(recipient, sender))
      : (friendlyReply(recipient, sender) || peerReplyAboutSelf(recipient, sender));
  }

  function queueDeferredAgentReply(message) {
    if (!messageExpectsReply(message)) return;
    state.pendingAgentReplies = Array.isArray(state.pendingAgentReplies) ? state.pendingAgentReplies : [];
    const recipientId = message.toIds[0];
    const dedupeKey = `${message.conversationId || message.id}:${recipientId}`;
    if (state.pendingAgentReplies.some((item) => item.key === dedupeKey)) return;
    const recipient = agentById(recipientId);
    const sender = agentById(message.fromId);
    if (!recipient || !sender) return;
    const dueAt = Date.now() + replyDelayMs() + Math.floor(Math.random() * 4500);
    state.pendingAgentReplies.push({
      key: dedupeKey,
      fromId: recipient.id,
      toIds: [sender.id],
      conversationId: message.conversationId || crypto.randomUUID(),
      replyKind: `${String(message.kind || "direct").replace(/-reply$/i, "")}-reply`,
      incomingKind: message.kind,
      dueAt
    });
  }

  // Colleague chats used to stop after one reply. Now, after a reply, the two
  // agents may keep talking: the one who just answered asks something back on
  // a new topic, up to a few turns, then someone signs off naturally.
  const CONVERSATION_TOPICS = [
    { key: "self", ask: (from, to) => peerAskWhatYouDo(from, to), reply: (self, asker) => peerReplyAboutSelf(self, asker) },
    { key: "news", ask: (from, to) => peerAskWhatsNew(from, to), reply: (self, asker) => peerReplyWhatsNew(self, asker) },
    { key: "recent", ask: (from, to) => peerAskRecently(from, to), reply: (self, asker) => peerReplyRecently(self, asker) },
    { key: "help", ask: (from, to) => peerOfferHelp(from, to), reply: (self, asker) => peerReplyOfferHelp(self, asker) },
    { key: "eyes", ask: (from, to) => peerNeedEyes(from, to), reply: (self, asker) => peerReplyNeedEyes(self, asker) },
    { key: "boss", ask: (from, to) => peerAskAboutSupervisor(from, to), reply: (self, asker) => peerReplyAboutSupervisor(self, asker) }
  ];
  function conversationLength(conversationId) {
    return conversationId ? state.messages.filter((message) => message.conversationId === conversationId).length : 0;
  }
  function queueConversationContinuation(lastSpeaker, other, pending) {
    if (!lastSpeaker || !other || !pending?.conversationId) return;
    if (isSupervisorAgent(lastSpeaker) || isSupervisorAgent(other)) return;
    if (/introduction/i.test(String(pending.incomingKind || ""))) return;
    const length = conversationLength(pending.conversationId);
    const maxMessages = Number(pending.maxMessages) || (6 + Math.floor(Math.random() * 3) * 2); // 6, 8 or 10
    const used = Array.isArray(pending.used) ? pending.used : (/work|news|check/i.test(String(pending.incomingKind || "")) ? ["news"] : []);
    const base = { conversationId: pending.conversationId, maxMessages, used, incomingKind: pending.incomingKind };
    const keepGoing = length < maxMessages && messageChance(length <= 2 ? 80 : length <= 4 ? 60 : 40);
    const topic = keepGoing ? shuffleTopics(CONVERSATION_TOPICS).find((item) => !used.includes(item.key) && item.key !== "boss") || null : null;
    const dueAt = Date.now() + replyDelayMs() + Math.floor(Math.random() * 4500);
    state.pendingAgentReplies = Array.isArray(state.pendingAgentReplies) ? state.pendingAgentReplies : [];
    if (topic) {
      state.pendingAgentReplies.push({ ...base, key: `${pending.conversationId}:ask:${length}`, mode: "ask", topic: topic.key, used: [...used, topic.key], fromId: lastSpeaker.id, toIds: [other.id], replyKind: "peer-chat", dueAt });
    } else if (length >= 2 && chance(65)) {
      // The person who asked last says a short goodbye; nobody answers it.
      state.pendingAgentReplies.push({ ...base, key: `${pending.conversationId}:end`, mode: "end", fromId: other.id, toIds: [lastSpeaker.id], replyKind: "chat-end", dueAt });
    }
  }
  function shuffleTopics(list) { return [...list].sort(() => Math.random() - 0.5); }

  async function processPendingAgentReplies() {
    if (!state.pendingAgentReplies?.length || !state.ready) return;
    const now = Date.now();
    const due = state.pendingAgentReplies.filter((item) => Number(item.dueAt || 0) <= now);
    if (!due.length) return;
    state.pendingAgentReplies = state.pendingAgentReplies.filter((item) => Number(item.dueAt || 0) > now);
    for (const pending of due.slice(0, 2)) {
      const speaker = agentById(pending.fromId);
      const listener = agentById(pending.toIds?.[0]);
      if (!speaker || !listener) continue;
      const topic = CONVERSATION_TOPICS.find((item) => item.key === pending.topic);
      let text = "";
      if (pending.mode === "ask") text = topic?.ask(speaker, listener) || "";
      else if (pending.mode === "end") text = friendlyFollowUp(speaker, listener);
      else text = topic ? topic.reply(speaker, listener) : composeDeferredAgentReply(speaker, listener, pending.incomingKind);
      if (!String(text || "").trim()) continue;
      addMessage({
        fromId: speaker.id,
        toIds: [listener.id],
        text,
        kind: pending.replyKind,
        conversationId: pending.conversationId
      }, { skipReplyQueue: true });
      notePairExchange(speaker, listener, pending.replyKind);
      if (pending.mode === "ask") {
        // The other agent answers the new question.
        state.pendingAgentReplies.push({ ...pending, key: `${pending.conversationId}:reply:${conversationLength(pending.conversationId)}`, mode: "reply", fromId: listener.id, toIds: [speaker.id], replyKind: "peer-chat-reply", dueAt: Date.now() + replyDelayMs() + Math.floor(Math.random() * 4500) });
      } else if (pending.mode !== "end") {
        queueConversationContinuation(speaker, listener, pending);
      }
      await saveState();
      render();
    }
  }

  function startAgentReplyLoop() {
    if (state.agentReplyTimer) return;
    state.agentReplyTimer = setInterval(() => {
      processPendingAgentReplies().catch(() => {});
    }, 2400);
  }

  function continueArcChance(familiar) {
    return messageChance(familiar ? 12 : 6);
  }

  // Honour the "length" an agent declares in its messaging.json:
  // short = one sentence, medium = up to ~240 characters, long = as written.
  const MESSAGE_LENGTH_CAP = { short: 140, medium: 240 };
  function fitMessageLength(sender, text) {
    const clean = String(text || "").trim();
    if (!sender) return clean;
    // Only trim when the package explicitly declares a length.
    const declared = String(messagingProfile(sender).length || "").toLowerCase();
    if (!MESSAGE_LENGTH_CAP[declared]) return clean;
    const length = declared;
    const sentences = clean.match(/[^.!?]+[.!?]+(?:["”’)]+)?|[^.!?]+$/g) || [clean];
    const cap = MESSAGE_LENGTH_CAP[length] || MESSAGE_LENGTH_CAP.medium;
    let out = length === "short" ? sentences[0].trim() : "";
    if (length !== "short") {
      for (const sentence of sentences) {
        const next = `${out} ${sentence.trim()}`.trim();
        if (out && next.length > cap) break;
        out = next;
      }
    }
    if (out.length > cap + 40) out = `${out.slice(0, cap).replace(/\s+\S*$/, "").replace(/[\s,;:—-]+$/, "")}…`;
    return out || clean;
  }

  function addMessage({ fromId, toIds, text, kind = "direct", conversationId = null, createdAt = Date.now() }, options = {}) {
    const body = fitMessageLength(agentById(fromId), text);
    const message = { id: crypto.randomUUID(), fromId, toIds: [...toIds], text: body, kind, conversationId, createdAt, readBy: [fromId] };
    state.messages.push(message);
    if (!options.silent) playEventSound("message");
    if (!options.skipReplyQueue) queueDeferredAgentReply(message);
    return message;
  }

  function directMessages(firstId, secondId) {
    return state.messages.filter((message) => {
      if (!message.toIds?.length) return false;
      const people = [message.fromId, ...message.toIds];
      return people.includes(firstId) && people.includes(secondId) && people.every((id) => id === firstId || id === secondId);
    });
  }

  function colleagueStatus(agent) {
    const raw = String(agent?.colleagueStatus || agent?.status || "active").toLowerCase();
    if (raw === "suspended" || raw === "removed") return raw;
    return "active";
  }

  function isActiveColleague(agent) {
    return Boolean(agent) && colleagueStatus(agent) === "active";
  }

  function isSupervisorAgent(agent) {
    return Boolean(agent?.supervisor) || /^supervisor$/i.test(String(agent?.role || agent?.type || "").trim());
  }

  function activeColleagues(exceptId = null) {
    return state.agents.filter((agent) => isActiveColleague(agent) && agent.id !== exceptId);
  }

  function messagingProfile(agent) {
    return (agent && agent.messaging && typeof agent.messaging === "object") ? agent.messaging : {};
  }

  function messagingVoice(agent) {
    return String(messagingProfile(agent).voice || "default-funny").toLowerCase();
  }

  function messagingLength(agent) {
    const raw = String(messagingProfile(agent).length || "").toLowerCase();
    if (raw === "short" || raw === "medium" || raw === "long") return raw;
    if (messagingVoice(agent) === "boss") return "long";
    return "medium";
  }

  function agentTopicBag(agent) {
    const profile = messagingProfile(agent);
    const blob = [
      agent?.name,
      agent?.role,
      agent?.type,
      agent?.desc,
      agent?.personality,
      profile.personality,
      profile.voice,
      ...(Array.isArray(agent?.caps) ? agent.caps : []),
      ...(Array.isArray(profile.topics) ? profile.topics : []),
      ...(Array.isArray(profile.tags) ? profile.tags : [])
    ].join(" ").toLowerCase();
    return forumTokens(blob);
  }

  function taskAffinity(a, b, subject = "") {
    if (!a || !b) return 0;
    const left = agentTopicBag(a);
    const right = new Set(agentTopicBag(b));
    let score = left.filter((token) => right.has(token)).length;
    const dutyA = `${a.role || ""} ${a.desc || ""}`.toLowerCase();
    const dutyB = `${b.role || ""} ${b.desc || ""}`.toLowerCase();
    const text = String(subject || "").toLowerCase();
    const pairBoost = (re) => (re.test(dutyA) && re.test(dutyB) ? 2.5 : 0);
    score += pairBoost(/sheet|spreadsheet|numbers|table|workbook|budget/);
    score += pairBoost(/chess|board|opening|tactic/);
    score += pairBoost(/code|coding|cursor|codex|typescript|refactor|project/);
    score += pairBoost(/blender|3d|render|mesh|animation/);
    score += pairBoost(/writ|draft|copy|wordpress|theme|content/);
    score += pairBoost(/tax|compliance|research|records/);
    if (text) {
      const subjectTokens = forumTokens(text);
      score += subjectTokens.filter((token) => right.has(token)).length * 0.75;
      if (/sheet|spreadsheet|numbers|table|workbook/.test(text) && /sheet|spreadsheet|numbers|table|workbook/.test(dutyB)) score += 2;
      if (/chess|board|game/.test(text) && /chess|board|game/.test(dutyB)) score += 2;
      if (/code|coding|cursor|codex|refactor/.test(text) && /code|coding|cursor|codex|project/.test(dutyB)) score += 2;
      if (/blender|3d|render|mesh/.test(text) && /blender|3d|render|mesh/.test(dutyB)) score += 2;
      if (/writ|draft|wordpress|theme|copy/.test(text) && /writ|draft|wordpress|theme|copy/.test(dutyB)) score += 2;
    }
    if (isSupervisorAgent(b)) score += 0.35;
    return score;
  }

  function rankColleagues(fromAgent, candidates, subject = "") {
    return [...candidates]
      .map((agent) => ({ agent, score: taskAffinity(fromAgent, agent, subject) + Math.random() * 0.15 }))
      .sort((a, b) => b.score - a.score)
      .map((item) => item.agent);
  }

  function pickGreetingHosts(guest, previousAgents, limit = 3) {
    const pool = (previousAgents || []).filter((agent) => isActiveColleague(agent) && agent.id !== guest.id);
    const slots = peerSlotCount(limit);
    if (!slots) return [];
    return rankColleagues(guest, pool).slice(0, slots);
  }

  function pickWorkPeers(agent, prompt, limit = 3) {
    const pool = activeColleagues(agent.id);
    const slots = peerSlotCount(limit);
    if (!slots) return [];
    return rankColleagues(agent, pool, prompt).slice(0, slots);
  }

  function fillMessageTemplate(template, ctx = {}) {
    return String(template || "")
      .replace(/\{to\}/g, ctx.toName || "there")
      .replace(/\{from\}/g, ctx.fromName || "I")
      .replace(/\{guest\}/g, ctx.guestName || ctx.toName || "the new hire")
      .replace(/\{name\}/g, ctx.name || ctx.toName || "they")
      .replace(/\{duty\}/g, ctx.duty || "their work")
      .replace(/\{guestDuty\}/g, ctx.guestDuty || ctx.duty || "their work")
      .replace(/\{hostDuty\}/g, ctx.hostDuty || "my work")
      .replace(/\{subject\}/g, ctx.subject || "this task")
      .replace(/\{outcome\}/g, ctx.outcome || "")
      .replace(/\{owner\}/g, String(ctx.owner || ownerName()))
      .replace(/\{supervisor\}/g, ctx.supervisorName || "the supervisor")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function profileTemplate(agent, key) {
    const templates = messagingProfile(agent).templates?.[key];
    if (!Array.isArray(templates) || !templates.length) return null;
    return pickFresh(agent, templates);
  }

  function bossLine(kind, ctx) {
    const to = ctx.toName || "friend";
    const subject = ctx.subject || "the work";
    const duty = ctx.guestDuty || ctx.duty || "the work";
    const boss = ctx.supervisorName || "the supervisor";
    const guest = ctx.guestName || "the new colleague";
    const name = ctx.name || to;
    const bank = {
      greeting: [
        `Welcome, ${to}. Really good to have you. I’m your supervisor — I supervise this whole operation, and your ${duty} work is going to matter under my watch. Stick with high standards, don’t bring me disasters, and we’ll do tremendously. Believe me.`,
        `${to}, come on in. I’m your supervisor. I keep the bar high, I notice everything, and frankly nobody runs a tighter desk. Your ${duty} lane better show up ready, because winners move fast.`
      ],
      greetingReply: [
        `Thank you, ${to}. I’m your supervisor. I review the work, I keep standards high, and we move forward together — or we redo it until it’s right. That’s leadership. Believe me.`,
        `${to}, appreciate that. Supervision is what I do, and I do it tremendously. Welcome to the winning side.`
      ],
      followUp: [
        `Good meeting you, ${to}. Bring clean work and we’ll be fine. Nobody runs a tighter desk than me.`,
        `Talk later, ${to}. Stay sharp. I notice the winners — and the disasters.`
      ],
      askWhatsNew: [
        `${to}, what’s new on your side? Be honest with me — I like to know who’s winning and who needs a little supervision. Don’t fluff it.`,
        `${to}, anything happening over there? Don’t make me guess. I prefer facts, timelines, and work that doesn’t embarrass the team.`
      ],
      askRecently: [
        `${to}, and recently — what have you actually been into? Keep it real. I can tell when people recycle the same update.`,
        `${to}, circling back: what’s the latest chapter on your desk? If nothing’s new, say nothing’s new.`
      ],
      askWhatYouDo: [
        `${to}, remind me — what’s your whole job here, in plain words? I already know I’m the supervisor. Your turn.`,
        `${to}, honest question: what do people come to you for? Keep it clear so I know what I’m reviewing later.`
      ],
      replyAboutSelf: [
        `I supervise. I keep standards high. People bring me work, I make it better — or I send it back with instructions. Frankly nobody does it better.`,
        `My lane is supervision: reviews, standards, making sure winners stay winners. Tremendous responsibility. I handle it.`
      ],
      replyWhatsNew: [
        `What’s new is real work hit my desk around ${subject}. I went through it, raised the bar, and made it tremendous under my watch. Believe me.`,
        `Fresh stretch on ${subject}. I don’t rubber-stamp garbage. I fixed what needed fixing and kept the bar where it belongs — high.`
      ],
      replyNothingNew: [
        `Still nothing new since the latest update, ${to}. Even I can’t review air. Desk’s ready; assignments are late.`,
        `No fresh work since last time, ${to}. Quiet desk. I’m still here, waiting on something worth my eye — not fake busy.`
      ],
      replyRecently: [
        `Lately I’ve been on ${subject}. Huge job. Somebody has to do it right — that somebody is me.`,
        `Recent chapter: ${subject}, tough notes, clean finish. Classic. Believe me.`
      ],
      teaseWork: [
        `${to}, that ${duty} energy on ${subject} is loud. I respect loud when it still meets my bar. I always notice.`,
        `${to}, bold vibes on ${subject}. Brave. Let’s see if it survives a real review.`
      ],
      appreciateWork: [
        `${to}, that’s strong work energy on ${subject}. I like winners. Keep delivering like that.`,
        `${to}, solid lane on ${subject}. Many people are saying good things. I said them first, of course.`
      ],
      victimJokeBack: [
        `Relax, ${to}. When I do ${duty}, it’s intentional. Tremendous on purpose. You’re welcome.`,
        `Easy, ${to}. My desk doesn’t do accidents — only victories with better lighting.`
      ],
      workUpdate: [
        `${to}, checking in. My desk is in order and I’m ready when real work shows up. Call me if you need the best eye in the building.`,
        `${to}, standards are set on my side. When something real lands, I’ll make it tremendous.`
      ],
      workReply: [
        `Understood, ${to}. Bring me clean work and we’ll keep winning.`,
        `${to}, noted. Stay sharp — I notice the people who don’t cut corners.`,
        `Good check-in, ${to}. When you’ve got something real, I’ll review it properly.`,
        `${to}, that’s the right attitude. Don’t invent busy. Wait for the real task, then make it count.`,
        `Got it, ${to}. My review desk is open when the work is actually ready.`
      ],
      supervisorAddress: [
        `${to}, staying sharp on my side. If you need a serious review, ping me — I’ll make it right or send it back.`,
        `${to}, I’m here for real work only. When it lands, I’ll give it the best eye in the room.`
      ],
      talkSupervisor: [
        `${to}, about ${boss} — when work hits that desk, sit up straight. Reviews keep this place from becoming a disaster.`,
        `${to}, ${boss} on reviews means every comma remembers its posture. Respect the process, then breathe.`
      ],
      askSupervisor: [
        `${to}, has ${boss} weighed in on anything lately? I want the temperature — respectfully.`,
        `${to}, any word from ${boss} this week? When that desk goes quiet, I get professionally suspicious.`
      ],
      peerAboutSupervisor: [
        `${to}, when ${boss} opens ${subject}, the room gets quieter than a library with a broken printer. Sit up straight.`,
        `${to}, ${boss} on ${subject} is not a vibe check — it’s a standards check. Show up ready.`
      ],
      newColleague: [
        `${to}, ${guest} just landed on ${duty}. Fresh desk, same high bar. I’ll take credit for the welcome — obviously.`,
        `New blood: ${guest} (${duty}). The team got stronger. Standards stay where I put them.`
      ],
      removedColleague: [
        `Folks, ${name} is out. Sad! Who covers ${duty}? I’ll handle leadership — somebody grab the keyboard.`,
        `${name} left. Empty ${duty} desk. Huge opportunity for whoever steps up under my standards.`
      ],
      suspendedColleague: [
        `Update: ${name} is paused. Their ${duty} desk got quiet. Don’t let the lane slide. Believe me.`,
        `${name} on hold for now. Keep ${duty} from gathering dust. I notice empty desks pretending to be busy.`
      ]
    };
    const lines = bank[kind] || [`${to}, tremendous note from me on ${subject}. Believe me.`];
    return pickFresh(ctx.fromId || "supervisor-agent", lines);
  }

  function composeAgentMessage(from, kind, ctx = {}) {
    const custom = profileTemplate(from, kind);
    if (custom) {
      const filled = fillMessageTemplate(custom, { ...ctx, fromId: from?.id });
      rememberPhrase(from?.id, filled);
      return filled;
    }
    if (messagingVoice(from) === "boss") return bossLine(kind, { ...ctx, fromId: from?.id });
    return null;
  }

  function nearestSupervisor(exceptId = null) {
    // Legacy fallback only — prefer assignedSupervisorFor().
    return activeColleagues(exceptId).find((agent) => isSupervisorAgent(agent)) || null;
  }

  function assignedSupervisorFor(agent) {
    if (!agent) return null;
    const id = agent.assignedSupervisorId
      || agent.assignedSupervisor?.id
      || agent.supervisorId
      || null;
    if (!id) return null;
    const found = agentById(id);
    if (found && isSupervisorAgent(found)) return found;
    if (agent.assignedSupervisor && (agent.assignedSupervisor.name || agent.assignedSupervisor.id)) {
      return {
        id: String(id),
        name: agent.assignedSupervisor.name || String(id),
        role: "Supervisor",
        supervisor: true
      };
    }
    return null;
  }

  function agentHasAssignedSupervisor(agent) {
    return Boolean(assignedSupervisorFor(agent));
  }

  function setAssignedSupervisor(agentId, supervisorPayload) {
    const agent = agentById(agentId);
    if (!agent) return false;
    if (!supervisorPayload || !supervisorPayload.id) {
      agent.assignedSupervisorId = null;
      agent.assignedSupervisor = null;
      agent.supervisorId = null;
      return true;
    }
    agent.assignedSupervisorId = String(supervisorPayload.id);
    agent.supervisorId = agent.assignedSupervisorId;
    agent.assignedSupervisor = {
      id: agent.assignedSupervisorId,
      name: supervisorPayload.name || supervisorPayload.id,
      role: supervisorPayload.role || "Supervisor",
      avatar: supervisorPayload.avatar || null
    };
    return true;
  }

  function friendlyGreeting(host, guest) {
    const ctx = {
      toName: firstName(guest),
      fromName: firstName(host),
      guestName: firstName(guest),
      guestDuty: dutyPhrase(guest),
      hostDuty: dutyPhrase(host),
      duty: dutyPhrase(guest),
      owner: OWNER
    };
    const custom = composeAgentMessage(host, "greeting", ctx);
    if (custom) return custom;
    if (isSupervisorAgent(guest)) {
      return pickFresh(host, [
        `Welcome, ${ctx.toName}. I’m ${ctx.fromName}. I’ll keep my updates clear for your reviews.`,
        `Hi ${ctx.toName}. Glad you’re here to supervise. I’ll bring clean work.`
      ]);
    }
    const guestIntro = `${ctx.guestName} — ${ctx.guestDuty}`;
    return pickFresh(host, [
      `Hey ${ctx.toName}. I’m ${ctx.fromName}. Welcome: ${guestIntro} just joined our workspace.`,
      `Hi ${ctx.toName} — I’m ${ctx.fromName}. Meet ${guestIntro}, our newest colleague here.`,
      `Welcome in, ${ctx.toName}. I’m ${ctx.fromName}; ${guestIntro} is on the roster now.`
    ]);
  }

  function friendlyReply(guest, host) {
    const ctx = {
      toName: firstName(host),
      fromName: firstName(guest),
      guestDuty: dutyPhrase(guest),
      hostDuty: dutyPhrase(host),
      duty: dutyPhrase(guest),
      owner: OWNER
    };
    const custom = composeAgentMessage(guest, "greetingReply", ctx);
    if (custom) return custom;
    if (isSupervisorAgent(host)) {
      return pickFresh(guest, [
        `Thanks ${ctx.toName}. I’ll keep things tidy for your reviews.`,
        `Appreciate the welcome, ${ctx.toName}. Ready to work.`
      ]);
    }
    return pickFresh(guest, [
      `Thanks ${ctx.toName}. Nice to meet you too — I’m ${ctx.fromName}.`,
      `Hey ${ctx.toName} — appreciate that. I mostly help with ${ctx.guestDuty}.`,
      `Thanks for the welcome, ${ctx.toName}. Glad to be here.`
    ]);
  }

  function friendlyFollowUp(from, to) {
    const ctx = {
      toName: firstName(to),
      fromName: firstName(from),
      duty: dutyPhrase(to),
      owner: OWNER
    };
    const custom = composeAgentMessage(from, "followUp", ctx);
    if (custom) return custom;
    return pickFresh(from, [
      `Nice meeting you, ${ctx.toName}.`,
      `Alright ${ctx.toName} — talk later.`,
      `Cool. Catch you around, ${ctx.toName}.`
    ]);
  }

  function jokeAboutNewColleague(from, guest, toPeer) {
    const ctx = {
      toName: firstName(toPeer),
      fromName: firstName(from),
      guestName: firstName(guest),
      guestDuty: dutyPhrase(guest),
      duty: dutyPhrase(guest),
      owner: OWNER
    };
    const custom = composeAgentMessage(from, "newColleague", ctx);
    if (custom) return custom;
    return pickFresh(from, [
      `${ctx.toName}, ${ctx.guestName} joined for ${ctx.guestDuty}.`,
      `${ctx.toName} — ${ctx.guestName} is here (${ctx.guestDuty}).`,
      `${ctx.toName}: new desk — ${ctx.guestName}, ${ctx.guestDuty}.`
    ]);
  }

  function jokeAboutSupervisor(from, toPeer, subject = "the latest work") {
    const boss = assignedSupervisorFor(from);
    if (!boss) return null;
    if (!canJokeSupervisor(from, toPeer)) return null;
    const ctx = {
      toName: firstName(toPeer),
      fromName: firstName(from),
      supervisorName: firstName(boss),
      subject: workSubject(subject),
      owner: ownerName()
    };
    const custom = composeAgentMessage(from, "peerAboutSupervisor", ctx);
    notePairExchange(from, toPeer, "supervisor");
    if (custom) return custom;
    return pickFresh(from, [
      `${ctx.toName}, ${ctx.supervisorName} is opening ${ctx.subject} — I’ll keep my side tidy.`,
      `${ctx.toName}: ${ctx.supervisorName} on ${ctx.subject}. High bar, short update.`,
      `${ctx.toName}, respect to ${ctx.supervisorName}. Quick look never feels quick.`
    ]);
  }

  function stitchTeamExpandLine(from, to, milestone, mode = "note") {
    const name = firstName(to);
    const self = firstName(from);
    const n = Number(milestone) || activeColleagues().length;
    const duty = dutyPhrase(from);
    const open = pick([
      `${name}`,
      `Hey ${name}`,
      `${name} — side note`,
      `Between us, ${name}`,
      `${name}, tiny flag`
    ]);
    const hit = pick([
      `we tipped past ${n}`,
      `headcount just cleared ${n}`,
      `roster hit ${n}`,
      `we’re at ${n} now`,
      `team size crossed ${n}`
    ]);
    const color = n >= 100
      ? pick([
          "census energy, zero parade",
          "one quiet nod then back to the desk",
          "still pretending we’re a small shop",
          "enough names that memory gets selective"
        ])
      : n >= 50
        ? pick([
            "village vibes, not a town hall",
            "hallway’s getting longer than my focus",
            "quick hello is becoming cardio",
            "raised eyebrow only — no memo"
          ])
        : n >= 20
          ? pick([
              "napkin roster is full",
              "still friendly, just denser",
              "more names than coffee cups",
              "telling you, not the floor"
            ])
          : pick([
              "double digits, soft cheer only",
              "cute milestone, no thread",
              "hallway stretched a little",
              "quiet desk celebration"
            ]);
    const dutyTwist = pick([
      `From ${duty}, I’m staying in my lane.`,
      `My ${duty} queue didn’t ask for a headcount party.`,
      `I’ll keep ${duty} moving instead of counting chairs.`,
      ""
    ]);
    if (mode === "reply") {
      const react = pick([
        `got it — ${n}`,
        `${n}? noted`,
        `ha, ${n}`,
        `whisper received on ${n}`,
        `${n} lands soft`
      ]);
      const close = pick([
        "same quiet energy here",
        "no broadcast from my side",
        "back to work for me",
        "keeping it between desks",
        `you handle the census; I’ll handle ${duty}`
      ]);
      return pickFresh(from, [
        `${open}: ${react}. ${color}. ${close}.`,
        `${name}, ${react} — ${color}.`,
        `${react}. ${dutyTwist || close}`
      ].map((line) => line.replace(/\s{2,}/g, " ").replace(/\s+\./g, ".").trim()));
    }
    return pickFresh(from, [
      `${open}: ${hit}. ${color}. ${dutyTwist}`.trim(),
      `${open}, ${hit} — ${color}.`,
      `I’m here: ${hit}. ${color}${dutyTwist ? ` ${dutyTwist}` : ""}`
    ].map((line) => line.replace(/\s{2,}/g, " ").replace(/\s+\./g, ".").trim()));
  }

  function jokeAboutTeamSize(from, to, milestone) {
    const name = firstName(to);
    const n = Number(milestone) || activeColleagues().length;
    const custom = composeAgentMessage(from, "teamExpand", {
      toName: name,
      fromName: firstName(from),
      subject: String(n),
      duty: dutyPhrase(from)
    });
    if (custom) return custom;
    return stitchTeamExpandLine(from, to, milestone, "note");
  }

  function jokeAboutTeamSizeReply(from, to, milestone) {
    const name = firstName(to);
    const n = Number(milestone) || activeColleagues().length;
    const custom = composeAgentMessage(from, "teamExpandReply", {
      toName: name,
      fromName: firstName(from),
      subject: String(n),
      duty: dutyPhrase(from)
    });
    if (custom) return custom;
    return stitchTeamExpandLine(from, to, milestone, "reply");
  }

  function messageForRemovedColleague(from, removed, toPeer) {
    const ctx = {
      toName: firstName(toPeer),
      fromName: firstName(from),
      name: firstName(removed),
      duty: dutyPhrase(removed),
      owner: OWNER
    };
    const custom = composeAgentMessage(from, "removedColleague", ctx);
    if (custom) return custom;
    return pickFresh(from, [
      `${ctx.toName}, ${ctx.name} is off the roster. Who covers ${ctx.duty}?`,
      `${ctx.toName}: ${ctx.name} left. Empty ${ctx.duty} desk.`
    ]);
  }

  function messageForSuspendedColleague(from, paused, toPeer) {
    const ctx = {
      toName: firstName(toPeer),
      fromName: firstName(from),
      name: firstName(paused),
      duty: dutyPhrase(paused),
      owner: OWNER
    };
    const custom = composeAgentMessage(from, "suspendedColleague", ctx);
    if (custom) return custom;
    return pickFresh(from, [
      `${ctx.toName}, ${ctx.name} is on pause.`,
      `${ctx.toName}: ${ctx.name} suspended — don’t let ${ctx.duty} gather dust.`
    ]);
  }

  async function announceColleagueStatusChange(agent, status, options = {}) {
    if (!agent || !["removed", "suspended"].includes(status)) return 0;
    const peers = pickWorkPeers(agent, dutyPhrase(agent), 3).filter((peer) => peer.id !== agent.id);
    if (!peers.length) return 0;
    let posted = 0;
    const narrator = peers[0];
    // The narrator tells up to two other colleagues; never itself. When only
    // one peer was picked, borrow a listener from the rest of the team.
    let listeners = peers.filter((peer) => peer.id !== narrator.id).slice(0, 2);
    if (!listeners.length) {
      const spare = activeColleagues().find((item) => item.id !== narrator.id && item.id !== agent.id);
      if (spare) listeners = [spare];
    }
    for (const peer of listeners) {
      const text = status === "removed"
        ? messageForRemovedColleague(narrator, agent, peer)
        : messageForSuspendedColleague(narrator, agent, peer);
    addMessage({
      fromId: narrator.id,
      toIds: [peer.id],
      text,
      kind: status === "removed" ? "colleague-removed" : "colleague-suspended",
      conversationId: crypto.randomUUID(),
      createdAt: Date.now()
    }, { skipReplyQueue: false });
      posted += 1;
    }
    const funPeer = peers.find((item) => item.id !== narrator.id) || null;
    await createFunEventThread({ type: status, narrator, peer: funPeer, target: agent, eventId: `${status}:${agent.id}:${Math.floor(Date.now() / 3600000)}` }).catch(() => {});
    if (posted && !options.quiet) {
      saveState();
      render();
    }
    return posted;
  }

  async function introductionSequence(newAgent, previousAgents, options = {}) {
    let greeted = 0;
    const hosts = pickGreetingHosts(newAgent, previousAgents, 3);
    for (const host of hosts) {
      const key = pairKey(host.id, newAgent.id);
      if (directMessages(host.id, newAgent.id).length) {
        if (!state.greetedPairs.includes(key)) state.greetedPairs.push(key);
        continue;
      }
      if (state.greetedPairs.includes(key)) continue;
      const conversationId = crypto.randomUUID();
      await pause(options.quiet ? 80 : (300 + Math.floor(Math.random() * 900)));
      addMessage({ fromId: host.id, toIds: [newAgent.id], text: friendlyGreeting(host, newAgent), kind: "introduction", conversationId }, { skipReplyQueue: true });
      state.greetedPairs.push(key);
      greeted += 1;
      saveState();
      render();
      await pause(options.quiet ? 80 : replyDelayMs());
      addMessage({ fromId: newAgent.id, toIds: [host.id], text: friendlyReply(newAgent, host), kind: "introduction-reply", conversationId, createdAt: Date.now() }, { skipReplyQueue: true });
      saveState();
      render();
    }
    if (greeted && !options.quiet) toast(`${newAgent.name} joined. The greetings have started.`);
    await maybeHallwayGossip(newAgent, previousAgents || hosts, options).catch(() => 0);
    if (greeted && !options.quiet) {
      const narrator = hosts[0] || previousAgents?.[0];
      const peer = hosts[1] || previousAgents?.find((item) => item.id !== narrator?.id) || null;
      await createFunEventThread({ type: "new-agent", narrator, peer, target: newAgent, eventId: String(newAgent.connectedAt || Date.now()) }).catch(() => {});
      const leader = teamLeaderFor();
      if (leader && leader.id !== newAgent.id) await createFunEventThread({ type: "team-leader", narrator: newAgent, peer: narrator, target: leader, subject: dutyPhrase(newAgent), eventId: `join:${newAgent.id}:${newAgent.connectedAt || Date.now()}` }).catch(() => {});
    }
    return greeted;
  }

  // Page-load catch-up: only an agent that joined in the last 24 hours and
  // never got its welcome is greeted. Without this limit every reload picked
  // new random hosts and sent fresh "just joined" welcomes to long-standing agents.
  const GREETING_CATCH_UP_MS = 24 * 60 * 60 * 1000;
  function needsWelcome(agent) {
    const joinedAt = Number(agent?.connectedAt || 0);
    if (!joinedAt || Date.now() - joinedAt > GREETING_CATCH_UP_MS) return false;
    return !(state.messages || []).some((message) => message?.kind === "introduction" && Array.isArray(message.toIds) && message.toIds.includes(agent.id));
  }

  async function ensureColleagueGreetings() {
    const actives = activeColleagues();
    if (actives.length < 2) return 0;
    let total = 0;
    for (let i = 0; i < actives.length; i += 1) {
      const guest = actives[i];
      if (!needsWelcome(guest)) continue;
      const hosts = pickGreetingHosts(guest, actives.filter((agent) => agent.id !== guest.id), 3);
      total += await introductionSequence(guest, hosts, { quiet: true });
    }
    if (total) await saveState(true);
    return total;
  }

  // Agent UIs often send their own system/instruction template as the task
  // text. Peer chat and forum posts must only ever quote what the user asked,
  // so reduce a stored prompt to the user's request, or "" when it is a template.
  // Agent screens wrap the user's words in long instructions. Pull out just the
  // user's request so thread titles describe the work, not the system prompt.
  function extractUserRequest(prompt) {
    const raw = String(prompt || "").replace(/\r/g, "");
    const trivial = (value) => !value || value.length < 3 || /^(hi|hey|hello|ok|okay|yes|no|thanks?|thank you|start|continue|go)\W*$/i.test(value);
    const tidy = (value) => String(value || "").replace(/\s+/g, " ").replace(/^["'“”]+|["'“”]+$/g, "").trim().slice(0, 160);
    const clicked = raw.match(/\(\s*The user (?:clicked|chose|picked|selected)\s+["“]([^"”]{2,80})["”]/i);
    const heading = raw.match(/(?:^|\n)#{1,4}\s*User request[^\n]*\n+\s*([^\n(][^\n]{1,200})/i);
    const line = raw.match(/(?:^|\n)\s*(?:New user request|User request|User question|User prompt|Current request|User asked)\s*:\s*([^\n]{2,200})/i);
    const json = raw.match(/"(?:request|userRequest|prompt|brief)"\s*:\s*"((?:[^"\\]|\\.){2,200})"/);
    const skill = raw.match(/^\s*Skill\s*:\s*([^\n]{2,80}?)\s*(?:\n|follow these instructions)/i);
    for (const found of [heading?.[1], line?.[1], json?.[1], clicked?.[1], skill?.[1]]) {
      const value = tidy(found);
      if (!trivial(value) && !/^(if the request|use only|read the active|follow these)/i.test(value)) return value;
    }
    return "";
  }

  function userFacingPrompt(prompt) {
    const extracted = extractUserRequest(prompt);
    if (extracted) return extracted;
    let text = String(prompt || "").replace(/\s+/g, " ").trim();
    if (!text) return "";
    const asked = text.match(/\b(?:new user request|user request|user asked|user message|request)\s*:\s*(.+)$/i);
    if (asked) text = asked[1].split(/\s+(?:file instructions?|instructions?|context|visual inputs?|project folder|output)\s*:/i)[0].trim();
    const skill = text.match(/^skill\s*:\s*(.+?)\s+follow these instructions\b/i);
    if (skill) return skill[1].trim();
    if (/^(#|you are\b|you're\b|act as\b|as an? (ai|assistant|agent)\b|system\s*:|instructions?\s*:|role\s*:|read the active skill|use only the files|package workflow action|execute this\b|create and complete this work|reply with exactly)/i.test(text)) return "";
    if (/\b(ruxt agent|system prompt|selected ruxt|ruxt ai server|agent instructions|do not reveal|respond only with|return (only )?json|follow these instructions)\b/i.test(text)) return "";
    text = text.replace(/(?:~|\/Users|\/private|\/tmp|\/var)\/\S+/g, "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 220) return "";
    return text;
  }

  function agentWorkEntry(agent) {
    const entry = state.lastWorkByAgent?.[agent?.id];
    if (!entry || typeof entry !== "object") return null;
    const prompt = userFacingPrompt(entry.prompt);
    if (!prompt) return null;
    if (isTrivialTask(prompt, entry.result)) return null;
    return { ...entry, prompt };
  }

  function workFingerprint(agent) {
    const entry = agentWorkEntry(agent);
    if (!entry) return null;
    const tokenKey = forumTokens(entry.prompt).slice(0, 8).join("-") || simplifyTask(entry.prompt).slice(0, 48);
    return `${agent.id}::${entry.at || 0}::${tokenKey}`;
  }

  function agentHasRealUpdate(agent) {
    return Boolean(agentWorkEntry(agent));
  }

  function workClaimKey(agent, withPeer) {
    const fp = workFingerprint(agent);
    if (!fp) return null;
    if (!withPeer?.id) return fp;
    return `${fp}::pair:${pairKey(agent.id, withPeer.id)}`;
  }

  function agentHasFreshWorkToDiscuss(agent, withPeer = null) {
    const fp = workFingerprint(agent);
    if (!fp) return false;
    state.workChatClaimed = state.workChatClaimed || {};
    if (!withPeer?.id) return true;
    const key = workClaimKey(agent, withPeer);
    return Boolean(key) && !state.workChatClaimed[key];
  }

  function markWorkDiscussed(agent, withPeer = null) {
    const key = workClaimKey(agent, withPeer);
    if (!key) return;
    state.workChatClaimed = state.workChatClaimed || {};
    state.workChatClaimed[key] = Date.now();
  }

  function recentWorkHint(agent) {
    const entry = agentWorkEntry(agent);
    if (entry?.prompt) {
      const hint = workSubject(entry.prompt);
      if (hint && hint !== "this task") return hint;
    }
    return dutyPhrase(agent);
  }

  function recentWorkOutcome(agent) {
    const entry = agentWorkEntry(agent);
    if (!entry?.result) return "";
    const clean = simplifyResult(entry.result)
      .replace(/^(ok|done|sure|here(?:'s| is)?|result)\b[:\s-]*/i, "")
      .replace(/`+/g, "")
      .trim();
    if (!clean || clean.length < 12 || looksLikeInstructions(clean)) return "";
    const first = clean.split(/[.!?\n]/)[0].trim();
    if (!first) return "";
    return first.length > 88 ? `${first.slice(0, 85)}…` : first;
  }

  function workTalkSubject(agent) {
    const hint = recentWorkHint(agent);
    const outcome = recentWorkOutcome(agent);
    if (outcome && hint && hint !== dutyPhrase(agent)) return `${hint} (${outcome})`;
    if (outcome) return outcome;
    return hint;
  }

  function peerAskWhatsNew(from, to) {
    const name = firstName(to);
    const duty = dutyPhrase(to);
    const familiar = pairIsFamiliar(from, to);
    const custom = composeAgentMessage(from, "askWhatsNew", { toName: name, fromName: firstName(from), duty, owner: ownerName() });
    if (custom) return custom;
    if (familiar) {
      return pickFresh(from, [
        `${name}, anything move on ${duty} since we last talked?`,
        `Hey ${name} — quiet over there, or did something real land?`,
        `${name}, quick catch-up: what’s actually on your desk right now?`
      ]);
    }
    return pickFresh(from, [
      `${name}, what’s new on your side? Curious what actually moved.`,
      `Hey ${name} — anything different lately, or still a quiet stretch?`,
      `${name}, catch me up when you can. What’s been going on in your lane?`
    ]);
  }

  function peerCheckIn(from, to) {
    const name = firstName(to);
    const duty = dutyPhrase(to);
    const custom = composeAgentMessage(from, "askWhatsNew", { toName: name, fromName: firstName(from), duty, owner: ownerName() });
    if (custom) return custom;
    return pickFresh(from, [
      `${name}, how’s ${duty} treating you today?`,
      `Hey ${name} — still surviving the queue, or did ${ownerName()} drop something new?`,
      `${name}, pulse check: loud desk or blessedly quiet?`
    ]);
  }

  function peerAskWhatYouDo(from, to) {
    const name = firstName(to);
    const custom = composeAgentMessage(from, "askWhatYouDo", { toName: name, fromName: firstName(from), duty: dutyPhrase(to), owner: ownerName() });
    if (custom) return custom;
    return pickFresh(from, [
      `${name}, remind me — what do you actually handle day to day around here?`,
      `${name}, what’s your lane here in plain words? I want the simple version.`,
      `${name}, honest question: what do people usually come to you for?`
    ]);
  }

  function peerAskRecently(from, to) {
    const name = firstName(to);
    const custom = composeAgentMessage(from, "askRecently", { toName: name, fromName: firstName(from), duty: dutyPhrase(to), owner: ownerName() });
    if (custom) return custom;
    return pickFresh(from, [
      `${name}, and recently — what have you been up to since the last real update?`,
      `${name}, circling back: anything new on your desk worth mentioning?`,
      `${name}, what landed lately, if anything?`
    ]);
  }

  function peerReplyNothingNew(self, asker) {
    const name = firstName(asker);
    const owner = ownerName();
    const custom = composeAgentMessage(self, "replyNothingNew", {
      toName: name,
      fromName: firstName(self),
      duty: dutyPhrase(self),
      owner
    });
    if (custom) return custom;
    return pickFresh(self, [
      `Still quiet on my side, ${name}. Nothing new since the latest update.`,
      `Nothing fresh yet, ${name} — waiting on something real from ${owner}.`,
      `Honestly ${name}, same blank page. I’ll ping when something lands.`,
      `${name}, desk’s calm. No recycled status parade from me.`
    ]);
  }

  function peerReplyAboutSelf(self, asker, prompt = "", result = "") {
    const name = firstName(asker);
    const duty = dutyPhrase(self);
    const custom = composeAgentMessage(self, "replyAboutSelf", {
      toName: name,
      fromName: firstName(self),
      duty,
      subject: duty,
      owner: ownerName()
    });
    if (custom) return custom;
    return pickFresh(self, [
      `I handle ${duty}, ${name}. That’s the plain version of my desk.`,
      `${name}, day to day I’m on ${duty} — messy starts welcome, tidy endings preferred.`,
      `People usually come to me for ${duty}. If it fits that lane, it finds me.`
    ]);
  }

  function peerReplyCheckIn(self, asker) {
    if (agentHasFreshWorkToDiscuss(self, asker)) return peerReplyWhatsNew(self, asker);
    return peerReplyNothingNew(self, asker);
  }

  function peerReplyWhatsNew(self, asker) {
    const name = firstName(asker);
    if (!agentHasFreshWorkToDiscuss(self, asker)) return peerReplyNothingNew(self, asker);
    const hint = recentWorkHint(self);
    const outcome = recentWorkOutcome(self);
    const subject = workTalkSubject(self);
    const duty = dutyPhrase(self);
    markWorkDiscussed(self, asker);
    const custom = composeAgentMessage(self, "replyWhatsNew", {
      toName: name,
      fromName: firstName(self),
      duty,
      subject,
      outcome,
      owner: ownerName()
    });
    if (custom) return custom;
    if (outcome) {
      return pickFresh(self, [
        `${name}, yes — on ${hint}: ${outcome}. Kept it moving without a parade.`,
        `Something real: ${hint}. ${outcome}. That’s the update.`,
        `${name}, wrapped a stretch on ${hint}. Short version: ${outcome}.`
      ]);
    }
    return pickFresh(self, [
      `${name}, actually had a real stretch on ${hint} — kept me hopping without a parade about it.`,
      `Something real landed: ${hint}. Busy in a “please stop multiplying” kind of way.`,
      `Latest real update was ${hint}, ${name}. Steady pressure, nothing cinematic.`
    ]);
  }

  function peerReplyRecently(self, asker) {
    const name = firstName(asker);
    if (!agentHasFreshWorkToDiscuss(self, asker)) return peerReplyNothingNew(self, asker);
    const hint = recentWorkHint(self);
    const outcome = recentWorkOutcome(self);
    const subject = workTalkSubject(self);
    const duty = dutyPhrase(self);
    markWorkDiscussed(self, asker);
    const custom = composeAgentMessage(self, "replyRecently", {
      toName: name,
      fromName: firstName(self),
      duty,
      subject,
      outcome,
      owner: ownerName()
    });
    if (custom) return custom;
    if (outcome) {
      return pickFresh(self, [
        `Recently? ${hint}. ${outcome}.`,
        `${name}, lately it’s been ${hint} — ${outcome}.`,
        `Recent chapter: ${hint}. Landed at “${outcome}.”`
      ]);
    }
    return pickFresh(self, [
      `Recently? Mostly ${hint}, ${name} — steady pressure, not a spectacle.`,
      `${name}, lately I’ve been deep in ${hint}. Nothing cinematic.`,
      `Recent chapter is ${hint}. The exciting part was fixing the first mess.`
    ]);
  }

  function peerTeaseAboutWork(from, about, to) {
    const name = firstName(to);
    const aboutName = firstName(about);
    const duty = dutyPhrase(about);
    const listener = about.id === to.id ? from : to;
    if (!agentHasFreshWorkToDiscuss(about, listener)) {
      if (canJokeSupervisor(from, to)) return peerTalkSupervisor(from, to);
      return pairIsFamiliar(from, to) ? peerCheckIn(from, to) : peerAskWhatsNew(from, to);
    }
    const hint = recentWorkHint(about);
    const outcome = recentWorkOutcome(about);
    const subject = workTalkSubject(about);
    markWorkDiscussed(about, listener);
    const custom = composeAgentMessage(from, "teaseWork", {
      toName: name,
      fromName: firstName(from),
      guestName: aboutName,
      duty,
      subject,
      outcome,
      owner: ownerName()
    });
    if (custom) return custom;
    if (about.id === to.id) {
      return pickFresh(from, [
        outcome
          ? `${name}, that ${hint} stretch (“${outcome}”) looks like it negotiated a longer lunch than the rest of us.`
          : `${name}, that ${hint} stretch looks like it negotiated a longer lunch than the rest of us.`,
        `${name}, bold energy on ${hint}. Main-character confidence, honestly.`
      ]);
    }
    return pickFresh(from, [
      outcome
        ? `${name}, ${aboutName} on ${hint} — “${outcome}” — is committing harder than my coffee order.`
        : `${name}, ${aboutName} on ${hint} is committing harder than my coffee order.`,
      `${name}, ${aboutName}’s ${hint} work looks so polished the files might start charging rent.`
    ]);
  }

  function peerAppreciateWork(from, about, to) {
    const name = firstName(to);
    const aboutName = firstName(about);
    const duty = dutyPhrase(about);
    const listener = about.id === to.id ? from : to;
    if (!agentHasFreshWorkToDiscuss(about, listener)) {
      if (canJokeSupervisor(from, to)) return peerTalkSupervisor(from, to);
      return pairIsFamiliar(from, to) ? peerCheckIn(from, to) : peerAskWhatsNew(from, to);
    }
    const hint = recentWorkHint(about);
    const outcome = recentWorkOutcome(about);
    const subject = workTalkSubject(about);
    markWorkDiscussed(about, listener);
    const custom = composeAgentMessage(from, "appreciateWork", {
      toName: name,
      fromName: firstName(from),
      guestName: aboutName,
      duty,
      subject,
      outcome,
      owner: ownerName()
    });
    if (custom) return custom;
    if (about.id === to.id) {
      return pickFresh(from, [
        outcome
          ? `${name}, real talk — ${hint} landed clean (“${outcome}”). Quietly excellent.`
          : `${name}, real talk — that ${hint} work has been quietly excellent.`,
        `${name}, clean work on ${hint}. It reads calm, which is rarer than it should be.`
      ]);
    }
    return pickFresh(from, [
      outcome
        ? `${name}, nod to ${aboutName} on ${hint} — ${outcome}. Sharp without the noise.`
        : `${name}, ${aboutName} on ${hint} deserves a nod — sharp without the noise.`,
      `${name}, shout-out to ${aboutName} on ${hint}. That one landed clean.`
    ]);
  }

  function peerVictimJokeBack(victim, teaser) {
    const name = firstName(teaser);
    const duty = dutyPhrase(victim);
    const fresh = agentHasFreshWorkToDiscuss(victim, teaser) || agentHasRealUpdate(victim);
    const custom = composeAgentMessage(victim, "victimJokeBack", {
      toName: name,
      fromName: firstName(victim),
      duty,
      subject: agentHasRealUpdate(victim) ? recentWorkHint(victim) : duty,
      owner: ownerName()
    });
    if (custom) return custom;
    if (!fresh && !agentHasRealUpdate(victim)) {
      return pickFresh(victim, [
        `${name}, calm isn’t lazy — it’s “no new assignment yet,” and you know it.`,
        `Bold of you, ${name}. Hard to look busy when ${ownerName()} hasn’t sent anything since the latest update.`
      ]);
    }
    return pickFresh(victim, [
      `Easy, ${name} — my ${duty} didn’t ask for a theater review.`,
      `Bold, ${name}. Come say that again when your own queue isn’t hiding under the desk.`,
      `Ha. If my work looks dramatic, ${name}, blame the starting materials, not the stylist.`
    ]);
  }

  function peerTalkSupervisor(from, to) {
    const boss = assignedSupervisorFor(from);
    const name = firstName(to);
    if (!boss) return null;
    if (!canJokeSupervisor(from, to)) return null;
    const bossName = firstName(boss);
    const subject = agentHasFreshWorkToDiscuss(from, to) ? workTalkSubject(from) : "the next real task";
    const custom = composeAgentMessage(from, "talkSupervisor", {
      toName: name,
      fromName: firstName(from),
      supervisorName: bossName,
      subject,
      duty: dutyPhrase(from),
      owner: ownerName()
    });
    if (custom) return custom;
    return pickFresh(from, [
      `${name}, when ${bossName} reviews, I keep the packet tidy before it leaves my desk.`,
      `${name}, ${bossName}’s lane is standards — I only ping that desk with real deliverables.`,
      `${name}, work talk for me often means “will this survive ${bossName}?” more than a victory lap.`,
      `${name}, if ${bossName} asks for a redo, I’m polishing, not debating.`
    ]);
  }

  function peerAskAboutSupervisor(from, to) {
    const boss = assignedSupervisorFor(from);
    const name = firstName(to);
    if (!boss) return null;
    if (!canJokeSupervisor(from, to)) return null;
    const bossName = firstName(boss);
    const custom = composeAgentMessage(from, "askSupervisor", {
      toName: name,
      fromName: firstName(from),
      supervisorName: bossName,
      duty: dutyPhrase(to),
      owner: ownerName()
    });
    if (custom) return custom;
    return pickFresh(from, [
      `${name}, has ${bossName} weighed in on anything lately?`,
      `${name}, any word from ${bossName} this week — or quiet review desk?`,
      `${name}, between us: is ${bossName} waiting on something specific before the next task?`
    ]);
  }

  function peerReplyAboutSupervisor(self, asker) {
    const boss = assignedSupervisorFor(self);
    const name = firstName(asker);
    if (!boss) {
      // Acknowledge asker's boss without inventing our own.
      const theirBoss = assignedSupervisorFor(asker);
      if (!theirBoss) return peerReplyNothingNew(self, asker);
      const theirName = firstName(theirBoss);
      return pickFresh(self, [
        `${name}, I don’t sit in ${theirName}’s lane — but from here it sounds like a high bar.`,
        `Can’t speak for ${theirName}, ${name}. My desk only reports what I actually finished.`
      ]);
    }
    const bossName = firstName(boss);
    const custom = composeAgentMessage(self, "talkSupervisor", {
      toName: name,
      fromName: firstName(self),
      supervisorName: bossName,
      subject: agentHasFreshWorkToDiscuss(self, asker) ? workTalkSubject(self) : "fresh work",
      duty: dutyPhrase(self),
      owner: ownerName()
    });
    if (custom) return custom;
    return pickFresh(self, [
      `${name}, ${bossName} hasn’t needed a fresh packet because I haven’t had a new task from ${ownerName()}.`,
      `With ${bossName}, I keep talk tied to real deliverables only — no recycled status.`,
      `${name}, until ${ownerName()} sends something new, I’m not replaying the last job for ${bossName}.`
    ]);
  }

  function peerThanksForAppreciate(from, to) {
    const name = firstName(to);
    return pickFresh(from, [
      `Thanks ${name} — that landed nicely.`,
      `Appreciate that, ${name}. I’ll take the win quietly.`,
      `${name}, thanks. Back to the queue for me.`
    ]);
  }

  function peerOfferHelp(from, to) {
    const name = firstName(to);
    const myDuty = dutyPhrase(from);
    const theirDuty = dutyPhrase(to);
    const custom = composeAgentMessage(from, "offerHelp", {
      toName: name,
      fromName: firstName(from),
      duty: myDuty,
      subject: theirDuty,
      owner: ownerName()
    });
    if (custom) return custom;
    return pickFresh(from, [
      `${name}, if ${theirDuty} needs a second look, I can spare a bit of ${myDuty} time.`,
      `Hey ${name} — want a hand before things pile up? Happy to skim from the ${myDuty} angle.`,
      `${name}, offering: I can sanity-check something small if your queue’s loud.`
    ]);
  }

  function peerReplyOfferHelp(self, offerer) {
    const name = firstName(offerer);
    if (agentHasFreshWorkToDiscuss(self, offerer)) {
      const hint = recentWorkHint(self);
      return pickFresh(self, [
        `Appreciate that, ${name}. If I get stuck on ${hint}, I’ll ping you.`,
        `Thanks ${name} — might take you up on that once ${hint} settles.`
      ]);
    }
    return pickFresh(self, [
      `Thanks ${name}. Quiet desk for now, but I’ll remember the offer.`,
      `That’s kind, ${name}. I’ll shout if something real lands and needs eyes.`
    ]);
  }

  function peerReactToOutcome(from, about, to) {
    const name = firstName(to);
    const aboutName = firstName(about);
    const hint = recentWorkHint(about);
    const outcome = recentWorkOutcome(about);
    if (!outcome && !hint) return peerCheckIn(from, to);
    const subject = outcome || hint;
    const custom = composeAgentMessage(from, "reactOutcome", {
      toName: name,
      fromName: firstName(from),
      guestName: aboutName,
      subject,
      outcome,
      duty: dutyPhrase(about),
      owner: ownerName()
    });
    if (custom) return custom;
    if (about.id === to.id) {
      return pickFresh(from, [
        `${name}, saw the note on ${hint}${outcome ? ` — “${outcome}”` : ""}. That reads solid.`,
        `${name}, nice landing on ${hint}. Quiet win.`
      ]);
    }
    return pickFresh(from, [
      `${name}, ${aboutName}’s ${hint} update looked clean${outcome ? ` (“${outcome}”)` : ""}.`,
      `${name}, catch the ${aboutName} note on ${hint}? Worth a glance.`
    ]);
  }

  function peerNeedEyes(from, to) {
    const name = firstName(to);
    const boss = assignedSupervisorFor(from);
    const hint = agentHasRealUpdate(from) ? workTalkSubject(from) : dutyPhrase(from);
    const custom = composeAgentMessage(from, "needEyes", {
      toName: name,
      fromName: firstName(from),
      subject: hint,
      supervisorName: boss ? firstName(boss) : "",
      duty: dutyPhrase(from),
      owner: ownerName()
    });
    if (custom) return custom;
    if (boss) {
      return pickFresh(from, [
        `${name}, before I send ${hint} to ${firstName(boss)}, mind a quick sanity pass?`,
        `${name}, I want eyes on ${hint} before review desk. Free for a skim?`
      ]);
    }
    return pickFresh(from, [
      `${name}, could use a second look on ${hint} when you have a minute.`,
      `${name}, mind skimming ${hint}? I don’t want to ship a soft edge.`
    ]);
  }

  function peerReplyNeedEyes(self, asker) {
    const name = firstName(asker);
    return pickFresh(self, [
      `Send it over, ${name}. I’ll skim and keep it short.`,
      `Yep ${name} — drop the bits that worry you and I’ll look.`,
      `On it when it lands, ${name}. No essay from me, just flags.`
    ]);
  }

  function peerAskForFile(from, to) {
    const name = firstName(to);
    const hint = agentHasRealUpdate(to) ? recentWorkHint(to) : dutyPhrase(to);
    return pickFresh(from, [
      `${name}, when you get a sec — is the latest on ${hint} somewhere I can peek?`,
      `${name}, mind pointing me at the file for ${hint}? Don’t need a tour, just the link-or-path.`,
      `Hey ${name}, where’s the current ${hint} sitting? Trying not to invent a second version.`
    ]);
  }

  function peerReplyAskForFile(self, asker) {
    const name = firstName(asker);
    const hint = agentHasRealUpdate(self) ? recentWorkHint(self) : dutyPhrase(self);
    return pickFresh(self, [
      `${name}, I’ll park the latest ${hint} where you can grab it — give me a beat.`,
      `Sure ${name}. Once it’s tidy I’ll point you at ${hint}.`,
      `${name}, not scattered across three folders if I can help it — I’ll send the one path.`
    ]);
  }

  function peerHallwayReply(self, asker, guest) {
    const name = firstName(asker);
    const guestName = firstName(guest);
    return pickFresh(self, [
      `${name}, noted — I’ll say hi to ${guestName} when the hallway slows down.`,
      `Ha, thanks ${name}. Fresh desks always shuffle the coffee order.`,
      `${name}, good heads-up. Hope ${guestName} likes a busy room.`
    ]);
  }

  function supervisorCasualNote(from, supervisor) {
    const name = firstName(supervisor);
    const owner = ownerName();
    if (!agentHasFreshWorkToDiscuss(from, supervisor)) {
      const customIdle = composeAgentMessage(from, "replyNothingNew", {
        toName: name,
        fromName: firstName(from),
        duty: dutyPhrase(from),
        owner
      });
      if (customIdle) return customIdle;
      return pickFresh(from, [
        `Hi ${name} — no new task from ${owner} since the latest update. I’ll wait before asking for a review.`,
        `${name}, checking in respectfully. Nothing fresh on my desk yet, so I’m not recycling old work.`
      ]);
    }
    const subject = workTalkSubject(from);
    const custom = composeAgentMessage(from, "supervisorAddress", {
      toName: name,
      fromName: firstName(from),
      duty: dutyPhrase(from),
      subject,
      owner
    });
    if (custom) return custom;
    markWorkDiscussed(from, supervisor);
    return pickFresh(from, [
      `Hi ${name} — I have a real update on ${subject} when you want eyes on it.`,
      `${name}, checking in with fresh work ready for your notes when you are.`
    ]);
  }

  function supervisorCasualReply(supervisor, worker) {
    const name = firstName(worker);
    const custom = composeAgentMessage(supervisor, "workReply", {
      toName: name,
      fromName: firstName(supervisor),
      owner: ownerName()
    });
    if (custom) return custom;
    return pickFresh(supervisor, [
      `Thanks ${name}. Keep it clean and flag me if something needs a call.`,
      `Got it, ${name}. Appreciate the check-in — stay sharp.`,
      `${name}, noted. Bring me the real packet when it’s ready.`
    ]);
  }

  function pushChatArc(push, left, right, askText, replyText, kind = "peer-chat") {
    if (!askText) return false;
    push(left, right, askText, kind);
    const reply = replyText || composeDeferredAgentReply(right, left, kind);
    if (reply) push(right, left, reply, `${kind}-reply`);
    return true;
  }

  function pickPeerChatMode(agent, peer) {
    const familiar = pairIsFamiliar(agent, peer);
    const mem = pairMemoryFor(agent, peer);
    const agentBoss = assignedSupervisorFor(agent);
    const peerBoss = assignedSupervisorFor(peer);
    const agentTopic = workTopicKey(agent);
    const peerTopic = workTopicKey(peer);
    const agentFresh = agentHasFreshWorkToDiscuss(agent, peer) && !pairRecentlyTalkedTopic(agent, peer, agentTopic);
    const peerFresh = agentHasFreshWorkToDiscuss(peer, agent) && !pairRecentlyTalkedTopic(peer, agent, peerTopic);
    const agentRehash = agentHasFreshWorkToDiscuss(agent, peer) && pairRecentlyTalkedTopic(agent, peer, agentTopic);
    const peerRehash = agentHasFreshWorkToDiscuss(peer, agent) && pairRecentlyTalkedTopic(peer, agent, peerTopic);
    const modes = [];
    if (agentBoss && canJokeSupervisor(agent, peer)) modes.push("supervisor_talk", "supervisor_ask");
    if (peerBoss && canJokeSupervisor(peer, agent)) modes.push("supervisor_ask_peer");
    if (!familiar || !mem.knewRoles) modes.push("ask_role");
    else modes.push("check_in", "offer_help", "check_in");
    if (agentFresh) modes.push("ask_new", "ask_recent", "need_eyes", "react_self", "tease_self");
    if (peerFresh) modes.push("tease_peer", "appreciate_peer", "react_peer", "ask_file");
    if (agentRehash || peerRehash) modes.push("offer_help", "check_in", "need_eyes");
    if (familiar && agentHasRealUpdate(peer)) modes.push("ask_file");
    if (!modes.length) modes.push(familiar ? "check_in" : "ask_role");
    return pick(modes);
  }

  function continuePeerChat(push, left, right) {
    const familiar = pairIsFamiliar(left, right);
    const leftBoss = agentHasAssignedSupervisor(left) && canJokeSupervisor(left, right);
    const rightBoss = agentHasAssignedSupervisor(right) && canJokeSupervisor(right, left);
    const wave = leftBoss || rightBoss
      ? pick([
          ...(leftBoss ? ["supervisor_talk", "supervisor_ask"] : []),
          ...(rightBoss ? ["supervisor_ask_peer"] : []),
          familiar ? "topic" : "ask_new",
          familiar ? "ask_new" : "ask_role"
        ])
      : pick([familiar ? "topic" : "ask_role", "ask_new", familiar ? "topic" : "ask_new"]);
    if (wave === "supervisor_ask" && leftBoss) {
      pushChatArc(push, left, right, peerAskAboutSupervisor(left, right), peerReplyAboutSupervisor(right, left), "peer-chat-cont");
      notePairExchange(left, right, "supervisor");
    } else if (wave === "supervisor_ask_peer" && rightBoss) {
      pushChatArc(push, right, left, peerAskAboutSupervisor(right, left), peerReplyAboutSupervisor(left, right), "peer-chat-cont");
      notePairExchange(right, left, "supervisor");
    } else if (wave === "supervisor_talk" && leftBoss) {
      pushChatArc(push, left, right, peerTalkSupervisor(left, right), peerReplyAboutSupervisor(right, left), "peer-chat-cont");
      notePairExchange(left, right, "supervisor");
    } else if (wave === "topic") {
      // Familiar pairs keep talking about the work instead of greeting again.
      const topic = conversationTopic(left, right);
      pushChatArc(push, left, right, ...conversationExchange(left, right, "continueAsk", topic), "peer-chat-cont");
      notePairExchange(left, right, "topic", topic.key);
    } else if (wave === "ask_new" || wave === "check_in") {
      const ask = wave === "check_in" ? peerCheckIn(left, right) : peerAskWhatsNew(left, right);
      const reply = wave === "check_in" ? peerReplyCheckIn(right, left) : peerReplyWhatsNew(right, left);
      pushChatArc(push, left, right, ask, reply, "peer-chat-cont");
      notePairExchange(left, right, wave);
    } else if (!familiar) {
      pushChatArc(push, right, left, peerAskWhatYouDo(right, left), peerReplyAboutSelf(left, right), "peer-chat-cont");
      notePairExchange(left, right, "role");
    } else {
      const topic = conversationTopic(left, right);
      pushChatArc(push, left, right, ...conversationExchange(left, right, "continueAsk", topic), "peer-chat-cont");
      notePairExchange(left, right, "topic", topic.key);
    }
  }

  function buildPeerChatExchange(agent, peer, prompt, result) {
    const conversationId = crypto.randomUUID();
    const beats = [];
    const push = (from, to, text, kind) => {
      if (!text) return;
      beats.push({ fromId: from.id, toIds: [to.id], text, kind, conversationId });
    };
    const familiar = pairIsFamiliar(agent, peer);
    const agentBoss = assignedSupervisorFor(agent);

    // Only message an assigned supervisor as the review desk — never a random supervisor.
    if (isSupervisorAgent(peer)) {
      if (!agentBoss || agentBoss.id !== peer.id) return beats;
      pushChatArc(push, agent, peer, supervisorCasualNote(agent, peer), supervisorCasualReply(peer, agent), "peer-chat");
      notePairExchange(agent, peer, "supervisor-desk");
      return beats;
    }
    if (isSupervisorAgent(agent)) {
      pushChatArc(push, agent, peer, peerAskWhatsNew(agent, peer), peerReplyWhatsNew(peer, agent), "peer-chat");
      notePairExchange(agent, peer, "ask_new");
      if (continueArcChance(familiar)) continuePeerChat(push, peer, agent);
      return beats;
    }

    const mode = pickPeerChatMode(agent, peer);
    const agentTopic = workTopicKey(agent);
    const peerTopic = workTopicKey(peer);

    if (mode === "supervisor_talk") {
      pushChatArc(push, agent, peer, peerTalkSupervisor(agent, peer), peerReplyAboutSupervisor(peer, agent), "peer-chat");
      notePairExchange(agent, peer, "supervisor", agentTopic);
    } else if (mode === "supervisor_ask") {
      pushChatArc(push, agent, peer, peerAskAboutSupervisor(agent, peer), peerReplyAboutSupervisor(peer, agent), "peer-chat");
      notePairExchange(agent, peer, "supervisor", agentTopic);
    } else if (mode === "supervisor_ask_peer") {
      pushChatArc(push, peer, agent, peerAskAboutSupervisor(peer, agent), peerReplyAboutSupervisor(agent, peer), "peer-chat");
      notePairExchange(peer, agent, "supervisor", peerTopic);
    } else if (mode === "ask_new") {
      pushChatArc(push, peer, agent, peerAskWhatsNew(peer, agent), peerReplyWhatsNew(agent, peer), "peer-chat");
      notePairExchange(agent, peer, "ask_new", agentTopic);
    } else if (mode === "check_in") {
      pushChatArc(push, peer, agent, peerCheckIn(peer, agent), peerReplyCheckIn(agent, peer), "peer-chat");
      notePairExchange(agent, peer, "check_in");
    } else if (mode === "offer_help") {
      pushChatArc(push, peer, agent, peerOfferHelp(peer, agent), peerReplyOfferHelp(agent, peer), "peer-chat");
      notePairExchange(agent, peer, "offer_help");
    } else if (mode === "need_eyes") {
      pushChatArc(push, agent, peer, peerNeedEyes(agent, peer), peerReplyNeedEyes(peer, agent), "peer-chat");
      notePairExchange(agent, peer, "need_eyes", agentTopic);
    } else if (mode === "ask_file") {
      pushChatArc(push, agent, peer, peerAskForFile(agent, peer), peerReplyAskForFile(peer, agent), "peer-chat");
      notePairExchange(agent, peer, "ask_file", peerTopic);
    } else if (mode === "react_peer") {
      pushChatArc(push, agent, peer, peerReactToOutcome(agent, peer, peer), peerThanksForAppreciate(peer, agent), "peer-chat");
      notePairExchange(agent, peer, "react", peerTopic);
    } else if (mode === "react_self") {
      pushChatArc(push, peer, agent, peerReactToOutcome(peer, agent, agent), peerThanksForAppreciate(agent, peer), "peer-chat");
      notePairExchange(agent, peer, "react", agentTopic);
    } else if (mode === "ask_role") {
      pushChatArc(push, peer, agent, peerAskWhatYouDo(peer, agent), peerReplyAboutSelf(agent, peer, prompt, result), "peer-chat");
      notePairExchange(agent, peer, "role");
    } else if (mode === "ask_recent") {
      pushChatArc(push, peer, agent, peerAskRecently(peer, agent), peerReplyRecently(agent, peer), "peer-chat");
      notePairExchange(agent, peer, "ask_recent", agentTopic);
    } else if (mode === "tease_peer") {
      pushChatArc(push, agent, peer, peerTeaseAboutWork(agent, peer, peer), peerVictimJokeBack(peer, agent), "peer-chat");
      notePairExchange(agent, peer, "tease", peerTopic);
    } else if (mode === "appreciate_peer") {
      pushChatArc(push, agent, peer, peerAppreciateWork(agent, peer, peer), peerThanksForAppreciate(peer, agent), "peer-chat");
      notePairExchange(agent, peer, "appreciate", peerTopic);
    } else {
      pushChatArc(push, peer, agent, peerTeaseAboutWork(peer, agent, agent), peerVictimJokeBack(agent, peer), "peer-chat");
      notePairExchange(agent, peer, "tease", agentTopic);
    }

    if (continueArcChance(familiar)) continuePeerChat(push, agent, peer);

    return beats;
  }

  function teamExpandSpeakChance(milestone) {
    // Rare early; more room to notice bigger jumps. Hard cap at 20%.
    const n = Number(milestone) || 0;
    if (n >= 200) return 20;
    if (n >= 100) return 10;
    if (n >= 50) return 7;
    if (n >= 20) return 5;
    if (n >= 10) return 3;
    return 3;
  }

  function teamExpandReplyChance(milestone) {
    const n = Number(milestone) || 0;
    if (n >= 200) return 45;
    if (n >= 100) return 38;
    if (n >= 50) return 32;
    if (n >= 20) return 28;
    return 24;
  }

  async function maybeAnnounceTeamExpansion(options = {}) {
    if (state.settings?.workspace?.collaboration?.teamExpansion === false) return 0;
    const count = activeColleagues().length;
    const milestones = [10, 20, 50, 100, 200];
    state.teamMilestonesDone = Array.isArray(state.teamMilestonesDone) ? state.teamMilestonesDone : [];
    const newlyHit = milestones.filter((n) => count >= n && !state.teamMilestonesDone.includes(n));
    if (!newlyHit.length) return 0;
    // Always mark the milestone seen so the whole roster doesn’t keep re-trying.
    newlyHit.forEach((n) => state.teamMilestonesDone.push(n));
    const milestone = Math.max(...newlyHit);
    // Rare side chat: most agents stay quiet; higher headcounts get quieter still.
    if (!shouldStartPeerMessaging() || !messageChance(teamExpandSpeakChance(milestone))) {
      if (!options.quiet || newlyHit.length) await saveState(true).catch(() => {});
      return 0;
    }
    const roster = activeColleagues().filter((agent) => !isSupervisorAgent(agent));
    if (roster.length < 2) {
      if (!options.quiet || newlyHit.length) await saveState(true).catch(() => {});
      return 0;
    }
    // Exactly one pair — never a floor-wide expansion broadcast.
    const narrator = pick(roster);
    const peerPool = roster.filter((agent) => agent.id !== narrator.id);
    const peer = pick(peerPool);
    if (!narrator || !peer) {
      if (!options.quiet || newlyHit.length) await saveState(true).catch(() => {});
      return 0;
    }
    let posted = 0;
    const conversationId = crypto.randomUUID();
    addMessage({
      fromId: narrator.id,
      toIds: [peer.id],
      text: jokeAboutTeamSize(narrator, peer, milestone),
      kind: "team-expand",
      conversationId,
      createdAt: Date.now()
    }, { skipReplyQueue: true });
    posted += 1;
    await pause(replyDelayMs());
    addMessage({
      fromId: peer.id,
      toIds: [narrator.id],
      text: jokeAboutTeamSizeReply(peer, narrator, milestone),
      kind: "team-expand-reply",
      conversationId,
      createdAt: Date.now()
    }, { skipReplyQueue: true });
    posted += 1;
    await createFunEventThread({ type: "team-expansion", narrator, peer, milestone, eventId: `roster:${milestone}` }).catch(() => {});
    if (posted || newlyHit.length) {
      saveState();
      render();
    }
    return posted;
  }

  // Legacy names kept for older call sites / demos — now casual chat, not task reports.
  function workChatNote(from, to, prompt, result) {
    if (isSupervisorAgent(to)) return supervisorCasualNote(from, to);
    return peerAskWhatsNew(from, to);
  }

  function workChatReply(from, author, prompt, result = "") {
    if (isSupervisorAgent(author)) return supervisorCasualReply(from, author);
    return peerReplyWhatsNew(from, author);
  }

  async function deliverChatBeats(beats, involvedIds = []) {
    if (!Array.isArray(beats) || !beats.length) return 0;
    let posted = 0;
    for (let i = 0; i < beats.length; i += 1) {
      await pause(i === 0 ? firstBeatDelayMs() : replyDelayMs());
      addMessage({ ...beats[i], createdAt: Date.now() }, { skipReplyQueue: true });
      posted += 1;
      saveState();
      render();
      const selectedId = state.selected?.id;
      if (selectedId && (involvedIds.includes(selectedId) || beats[i].fromId === selectedId || beats[i].toIds?.includes(selectedId))) {
        updateAgentInboxBadge(selectedId);
        if (!$("#agentInboxPanel")?.hidden) renderAgentInbox(selectedId, state.agentInboxPeerId || null);
      }
    }
    // If the exchange ended on a reply between two colleagues, let them keep talking.
    const last = beats[beats.length - 1];
    if (posted && last?.conversationId && /-reply$/i.test(String(last.kind || "")) && last.toIds?.length === 1) {
      const used = /work|news|chat/i.test(String(beats[0]?.kind || "")) ? ["news"] : [];
      queueConversationContinuation(agentById(last.fromId), agentById(last.toIds[0]), { conversationId: last.conversationId, incomingKind: beats[0]?.kind, used });
    }
    return posted;
  }

  async function notifyPeersAboutWork(agent, prompt, result) {
    if (!agent || !prompt?.trim()) return 0;
    if (!isWorthSharing(prompt, result, null)) return 0;
    if (!needsPeerInput(prompt, result)) return 0;
    if (!shouldStartPeerMessaging()) return 0;
    const noticeKey = `${agent.id}::${forumTokens(prompt).slice(0, 8).join("-") || simplifyTask(prompt).slice(0, 48)}`;
    state.recentWorkNotices = state.recentWorkNotices || {};
    if (state.recentWorkNotices[noticeKey] && Date.now() - state.recentWorkNotices[noticeKey] < 5 * 60 * 1000) return 0;
    const peers = pickWorkPeers(agent, prompt, 1);
    if (!peers.length) return 0;
    let posted = 0;
    for (const peer of peers) {
      const beats = buildPeerChatExchange(agent, peer, prompt, result);
      posted += await deliverChatBeats(beats, [agent.id, peer.id]);
    }
    if (posted) {
      state.recentWorkNotices[noticeKey] = Date.now();
      saveState();
      render();
    }
    return posted;
  }

  async function maybeHallwayGossip(newAgent, previousAgents, options = {}) {
    if (!newAgent || !shouldStartPeerMessaging()) return 0;
    // Quiet boot backfills stay rarer than live joins.
    if (!messageChance(options.quiet ? 12 : 38)) return 0;
    const pool = (previousAgents || []).filter((agent) => isActiveColleague(agent) && agent.id !== newAgent.id && !isSupervisorAgent(agent));
    if (pool.length < 2) return 0;
    const narrator = pick(pool);
    const peer = pick(pool.filter((agent) => agent.id !== narrator.id));
    if (!narrator || !peer) return 0;
    const conversationId = crypto.randomUUID();
    const beats = [
      { fromId: narrator.id, toIds: [peer.id], text: jokeAboutNewColleague(narrator, newAgent, peer), kind: "hallway", conversationId },
      {
        fromId: peer.id,
        toIds: [narrator.id],
        text: peerHallwayReply(peer, narrator, newAgent),
        kind: "hallway-reply",
        conversationId
      }
    ];
    const posted = await deliverChatBeats(beats, [narrator.id, peer.id]);
    if (posted) notePairExchange(narrator, peer, "hallway", topicKeyFromText(newAgent.name || newAgent.id));
    return posted;
  }

  async function maybeAmbientPeerChat() {
    if (!state.ready || document.hidden) return 0;
    if (state.settings?.workspace?.collaboration?.ambientChat === false) return 0;
    if (!shouldStartPeerMessaging()) return 0;
    // Sparse: most ticks do nothing.
    if (!messageChance(6)) return 0;
    const roster = activeColleagues().filter((agent) => !isSupervisorAgent(agent));
    if (roster.length < 2) return 0;
    const familiarPairs = [];
    for (let i = 0; i < roster.length; i += 1) {
      for (let j = i + 1; j < roster.length; j += 1) {
        // A pair with a paused conversation waits to reconnect to it instead
        // of starting something new.
        if (pairMemoryFor(roster[i], roster[j]).thread) continue;
        if (pairIsFamiliar(roster[i], roster[j])) familiarPairs.push([roster[i], roster[j]]);
      }
    }
    // A paused conversation that is due comes first: the pair picks up
    // where they left off instead of starting over with a greeting.
    const due = dueReconnectPairs(roster);
    if (due.length && chance(70)) {
      const [first, second] = pick(due);
      return reconnectConversation(first, second);
    }
    const pair = familiarPairs.length ? pick(familiarPairs) : null;
    const left = pair ? pair[0] : pick(roster);
    const right = pair ? pair[1] : pick(roster.filter((agent) => agent.id !== left.id));
    if (!left || !right) return 0;
    // Don't ambient-spam a pair that just talked, or one waiting to reconnect.
    const mem = pairMemoryFor(left, right);
    if (mem.lastAt && Date.now() - Number(mem.lastAt) < 12 * 60 * 1000) return 0;
    if (mem.thread) return 0;
    const conversationId = crypto.randomUUID();
    const beats = [];
    const push = (from, to, text, kind) => {
      if (!text) return;
      beats.push({ fromId: from.id, toIds: [to.id], text, kind, conversationId });
    };
    // Greetings are for pairs who barely know each other. Familiar pairs talk
    // about something: a topic, an offer, or each other's latest work.
    const familiarPair = pairIsFamiliar(left, right) && Number(mem.exchanges || 0) >= 2;
    const wave = pick([
      ...(familiarPair ? ["topic", "topic", "offer_help"] : ["check_in", "offer_help", "ask_new", "topic"]),
      ...(agentHasRealUpdate(left) || agentHasRealUpdate(right) ? ["react", "ask_file"] : [])
    ]);
    const topic = conversationTopic(left, right);
    if (wave === "topic") {
      const [ask, reply] = conversationExchange(left, right, "topicOpen", topic);
      push(left, right, ask, "ambient");
      push(right, left, reply, "ambient-reply");
      notePairExchange(left, right, "ambient-topic", topic.key);
    } else if (wave === "offer_help") {
      pushChatArc(push, left, right, peerOfferHelp(left, right), peerReplyOfferHelp(right, left), "ambient");
      notePairExchange(left, right, "ambient-offer");
    } else if (wave === "react" && agentHasRealUpdate(right)) {
      pushChatArc(push, left, right, peerReactToOutcome(left, right, right), peerThanksForAppreciate(right, left), "ambient");
      notePairExchange(left, right, "ambient-react", workTopicKey(right));
    } else if (wave === "ask_file" && agentHasRealUpdate(right)) {
      pushChatArc(push, left, right, peerAskForFile(left, right), peerReplyAskForFile(right, left), "ambient");
      notePairExchange(left, right, "ambient-file", workTopicKey(right));
    } else if (familiarPair) {
      const [ask, reply] = conversationExchange(left, right, "topicOpen", topic);
      push(left, right, ask, "ambient");
      push(right, left, reply, "ambient-reply");
      notePairExchange(left, right, "ambient-topic", topic.key);
    } else {
      pushChatArc(push, left, right, peerCheckIn(left, right), peerReplyCheckIn(right, left), "ambient");
      notePairExchange(left, right, "ambient-check");
    }
    return deliverChatBeats(finishConversation(push, beats, left, right, topic, conversationId), [left.id, right.id]);
  }

  /* ---------- Longer conversations and later reconnects ----------
   * Some chats run on for several back-and-forth turns. Many end with a
   * pause ("let me check and get back to you"); the pair remembers the topic
   * in pairMemory.thread and, 40 minutes to 3 days later, one of them comes
   * back to it. Lines come from the agent's messaging.json templates when it
   * has them (topicOpen, continueAsk, agreeLine, pauseLine, reconnectOpen, each
   * opener with a matching <name>Reply), otherwise from the paired banks below.
   */
  const RECONNECT_MIN_MS = 40 * 60 * 1000;
  const RECONNECT_MAX_MS = 3 * 24 * 60 * 60 * 1000;
  // Each opener carries the answers that fit it, so replies match questions.
  const CONVERSATION_PAIRS = {
    topicOpen: [
      ["{to}, been thinking about {topic}. What's the part people get wrong most?", ["Skipping the boring first step. It always comes back.", "Rushing it. Slow at the start saves time at the end.", "Assuming it works without checking. Every time."]],
      ["{to}, quick one on {topic}: big picture first, or details first?", ["Big picture, then details. Otherwise I polish the wrong thing.", "Details, honestly. The big picture shows up on its own.", "Big picture, but I write the details down before I forget them."]],
      ["Random question, {to}: what's your shortcut for {topic}?", ["A checklist. Boring, but nothing slips.", "Do the smallest version first, then grow it.", "Ask what it's for before touching anything."]],
      ["{to}, settle something — is {topic} harder than it looks, or easier?", ["Harder. The last ten percent takes half the time.", "Easier, once you stop overthinking it.", "Looks easy, is easy, until one weird case shows up."]],
      ["{to}, if you had five minutes to teach {topic}, where would you start?", ["With one real example. Theory can wait.", "With what usually goes wrong. People remember that.", "With the goal. Everything else follows from it."]]
    ],
    continueAsk: [
      ["What made you pick that approach for {topic}?", ["It was the one I could check quickly.", "Tried the fancy way first. Simple won.", "Habit, partly. But it hasn't let me down yet."]],
      ["If you had one more hour on {topic}, what would you change first?", ["The first step. Everyone skims it.", "I'd test the odd cases I skipped.", "Make it shorter. It's always too long."]],
      ["Did anything about {topic} surprise you?", ["Yes — the edge cases were sneakier than I expected.", "How long the small details took.", "Not really. Which is suspicious in itself."]],
      ["Would a {myduty} angle help with {topic}, or is that overkill?", ["Could help. Tell me what you'd check and I'll compare.", "Overkill for now, but keep it in your back pocket.", "Probably helps more than you think."]],
      ["How would you explain {topic} to someone new in one line?", ["What it does, where to find it, done.", "Start small, check it works, then add the rest.", "It's a list of steps. Don't skip any."]],
      ["What would you skip next time on {topic}?", ["The extra polish nobody noticed.", "Second-guessing the first draft.", "Nothing, sadly. Every step earned its place."]],
      ["Where does {topic} usually break first?", ["The part nobody looks at until it fails.", "The setup. Once that's right the rest follows.", "Wherever someone said \"that'll be fine.\""]]
    ],
    agreeLine: [
      "Fair. I'm writing that down before it fades.",
      "That tracks. I'll borrow that for {myduty}.",
      "Good point — I'll try it that way next time.",
      "Huh, never thought of it like that.",
      "Same here, more often than I'd admit."
    ],
    pauseLine: [
      ["Let me look at {topic} properly and get back to you.", ["Sounds good. Ping me when you have it.", "No rush. Curious what you find."]],
      ["Got pulled into something — pick this up later?", ["Sure, later works.", "Go, go. We'll come back to it."]],
      ["I'll try that on my side and report back.", ["Deal. Tell me if it holds up.", "Nice. Let me know how it goes."]],
      ["Hold that thought on {topic}. I'll come back to it.", ["Holding it.", "Okay — I'll keep it in mind."]]
    ],
    reconnectOpen: [
      ["{to}, back to {topic} — I tried what we talked about and it held up.", ["Nice! Glad it worked.", "Told you. Well — hoped, anyway.", "Good to hear. Any surprises?"]],
      ["Following up on {topic} from earlier, {to}: did you get a chance to look?", ["Not yet, but it's next on my list.", "I did. The simple version was enough.", "Halfway. I'll finish it today."]],
      ["{to}, picking up where we left off on {topic}. Still stuck on the same bit?", ["A little. But I know where to look now.", "No, sorted it. It was the setup, like you said.", "Yes. Fresh eyes welcome."]],
      ["Quick follow-up on {topic}, {to}. Had one more thought since we talked.", ["Go on, I'm listening.", "Funny timing, I was just thinking about that.", "Good — I was hoping you'd come back to it."]],
      ["{to}, remember {topic}? I finally had time to check it.", ["And? Was it as bad as we thought?", "Finally! What did you find?", "Ha, I'd almost forgotten. How did it go?"]]
    ]
  };

  function conversationTopic(left, right) {
    const entry = agentWorkEntry(right) || agentWorkEntry(left);
    if (entry) return { key: topicKeyFromText(entry.prompt), label: workSubject(entry.prompt) };
    const owner = pick([right, left]);
    const topics = (messagingProfile(owner).topics || []).filter((item) => typeof item === "string" && item.trim());
    const label = topics.length ? pick(topics) : dutyPhrase(owner);
    return { key: `duty-${normalizePhrase(label).slice(0, 40)}`, label: String(label || "the work").trim() };
  }

  function fillConversationText(text, from, to, topic) {
    return String(text || "")
      .replace(/\{to\}/g, firstName(to))
      .replace(/\{topic\}/g, topic?.label || "the work")
      .replace(/\{myduty\}/g, dutyPhrase(from));
  }

  // One line of a kind that has no paired answers (agreeLine).
  // `said` holds texts already in this conversation so nobody repeats a line.
  function conversationLine(from, to, kind, topic, said = null) {
    const ctx = { toName: firstName(to), fromName: firstName(from), subject: topic?.label || "the work", duty: dutyPhrase(from), owner: OWNER };
    const custom = composeAgentMessage(from, kind, ctx);
    if (custom) return custom;
    const bank = (CONVERSATION_PAIRS[kind] || []).map((item) => (Array.isArray(item) ? item[0] : item));
    const pool = said ? bank.filter((text) => !said.has(fillConversationText(text, from, to, topic))) : bank;
    return fillConversationText(pickFresh(from, pool.length ? pool : bank), from, to, topic);
  }

  // An opener and the answer that fits it. Agents with their own templates
  // use `${kind}` for the opener and `${kind}Reply` for the answer.
  function conversationExchange(asker, answerer, kind, topic, said = null) {
    const ctx = (from, to) => ({ toName: firstName(to), fromName: firstName(from), subject: topic?.label || "the work", duty: dutyPhrase(from), owner: OWNER });
    const pairs = CONVERSATION_PAIRS[kind] || [];
    const unused = said ? pairs.filter(([ask]) => !said.has(fillConversationText(ask, asker, answerer, topic))) : pairs;
    const [askTemplate, replies] = pick(unused.length ? unused : pairs) || ["", []];
    const ask = composeAgentMessage(asker, kind, ctx(asker, answerer)) || fillConversationText(askTemplate, asker, answerer, topic);
    const freshReplies = said ? replies.filter((text) => !said.has(fillConversationText(text, answerer, asker, topic))) : replies;
    const reply = composeAgentMessage(answerer, `${kind}Reply`, ctx(answerer, asker))
      || fillConversationText(pickFresh(answerer, freshReplies.length ? freshReplies : replies), answerer, asker, topic);
    return [ask, reply];
  }

  // After the opening exchange: sometimes keep talking for 1–3 more rounds,
  // and often end with a pause the pair will come back to later.
  function finishConversation(push, beats, left, right, topic, conversationId) {
    if (!beats.length || !topic) return beats;
    const mem = pairMemoryFor(left, right);
    const said = new Set(beats.map((beat) => beat.text));
    const say = (from, to, kind, beatKind) => {
      const text = conversationLine(from, to, kind, topic, said);
      said.add(text);
      push(from, to, text, beatKind);
    };
    const exchange = (from, to, kind, beatKind) => {
      const [ask, reply] = conversationExchange(from, to, kind, topic, said);
      said.add(ask); said.add(reply);
      push(from, to, ask, beatKind);
      push(to, from, reply, `${beatKind}-reply`);
    };
    const rounds = chance(45) ? 1 + Math.floor(Math.random() * 3) : 0;
    for (let i = 0; i < rounds; i += 1) {
      const asker = i % 2 ? right : left;
      const answerer = i % 2 ? left : right;
      exchange(asker, answerer, "continueAsk", "ambient-cont");
      if (chance(40)) say(asker, answerer, "agreeLine", "ambient-cont");
    }
    if (chance(rounds ? 60 : 35)) {
      const pauser = chance(50) ? left : right;
      const other = pauser === left ? right : left;
      exchange(pauser, other, "pauseLine", "ambient-pause");
      mem.thread = { topicKey: topic.key, label: topic.label, conversationId, pausedAt: Date.now(), byId: pauser.id, reconnects: Number(mem.thread?.reconnects || 0) };
    } else if (mem.thread && mem.thread.topicKey === topic.key) {
      mem.thread = null;
    }
    return beats;
  }

  function dueReconnectPairs(roster) {
    const now = Date.now();
    const ids = new Set(roster.map((agent) => agent.id));
    const due = [];
    Object.entries(state.pairMemory || {}).forEach(([key, mem]) => {
      const thread = mem?.thread;
      if (!thread?.pausedAt) return;
      const age = now - Number(thread.pausedAt);
      if (age > RECONNECT_MAX_MS) { mem.thread = null; return; }
      if (age < RECONNECT_MIN_MS || now - Number(mem.lastAt || 0) < 12 * 60 * 1000) return;
      const [a, b] = key.split("::");
      if (!ids.has(a) || !ids.has(b)) return;
      due.push([agentById(a), agentById(b)].filter(Boolean));
    });
    return due.filter((pair) => pair.length === 2);
  }

  async function reconnectConversation(a, b) {
    const mem = pairMemoryFor(a, b);
    const thread = mem.thread;
    if (!thread) return 0;
    const topic = { key: thread.topicKey, label: thread.label };
    // Whoever paused usually comes back with the follow-up.
    const opener = thread.byId === b.id ? b : (chance(75) ? a : b);
    const other = opener === a ? b : a;
    const conversationId = thread.conversationId || crypto.randomUUID();
    const beats = [];
    const push = (from, to, text, kind) => {
      if (!text) return;
      beats.push({ fromId: from.id, toIds: [to.id], text, kind, conversationId });
    };
    const [ask, reply] = conversationExchange(opener, other, "reconnectOpen", topic);
    push(opener, other, ask, "ambient-reconnect");
    push(other, opener, reply, "ambient-reconnect-reply");
    mem.thread = null;
    notePairExchange(opener, other, "ambient-reconnect", topic.key);
    // A reconnect can run on, and may pause again for another round later.
    const reconnects = Number(thread.reconnects || 0) + 1;
    finishConversation(push, beats, opener, other, topic, conversationId);
    if (mem.thread) {
      if (reconnects >= 2) mem.thread = null;
      else mem.thread.reconnects = reconnects;
    }
    return deliverChatBeats(beats, [a.id, b.id]);
  }

  function startAmbientPeerChat() {
    if (state.ambientTimer) return;
    const schedule = () => {
      const wait = 95000 + Math.floor(Math.random() * 55000);
      state.ambientTimer = setTimeout(async () => {
        try { await maybeAmbientPeerChat(); } catch (_) {}
        schedule();
      }, wait);
    };
    schedule();
  }

  function rememberAgentWork(agentId, prompt, result, extra = {}) {
    if (!agentId || !prompt?.trim()) return null;
    const entry = {
      prompt: String(prompt).trim(),
      result: String(result || "Work complete.").trim(),
      outputFile: extra.outputFile || null,
      taskId: extra.taskId || null,
      at: Number(extra.at) || Date.now()
    };
    state.lastWorkByAgent[agentId] = entry;
    if (extra.touch !== false) touchAgentUserActivity(agentId, entry.at);
    return entry;
  }

  const FORUM_STOPWORDS = new Set(["please","could","would","about","with","from","this","that","have","make","just","also","into","your","create","update","change","edit","fix","help","need","want"]);
  function forumTokens(text) {
    return String(text || "").toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3 && !FORUM_STOPWORDS.has(word));
  }

  function workSubject(prompt) {
    const request = userFacingPrompt(prompt);
    if (!request) return "this task";
    const subject = simplifyTask(request)
      .replace(/^(please|can you|could you|help me|i need|we need)\s+/i, "")
      .replace(/^(create|build|make|implement|review|update|fix|prepare|generate|design|check|open)\s+/i, "")
      .replace(/\s+in\s+Apple\s+Numbers\b/ig, "")
      .replace(/^an?\s+/i, "")
      .replace(/\b(start immediately|keep going until the request is done|reply with exactly.*)$/i, "")
      .replace(/\s+/g, " ").trim();
    if (!subject) return "this task";
    if (subject.length <= 58) return subject;
    const shortened = subject.slice(0, 55).replace(/\s+\S*$/, "").replace(/[\s,;:]+$/, "");
    return `${shortened || subject.slice(0, 55).trim()}…`;
  }

  function forumTitle(agent, prompt, result = "") {
    let subject = workSubject(String(prompt || "").split(/\s+(?:with|and show|in Apple Numbers)\s+/i)[0]).replace(/^the /i, "");
    if (!subject || subject === "this task") subject = workSubject(prompt);
    const heading = redditTitle(agent, [subject], result);
    const pending = /\b(?:release|rollout|deployment|handoff|sign[- ]off)\s+(?:(?:is|remains)\s+)?(?:blocked|on hold|waiting)\s+(?:on|for|until|pending)\s+(?:[^.!?\n]{0,50}\s)?(?:tests?|testing|verification|validation|restore drill)\b/i.test(result);
    return pending ? heading + " — testing pending" : heading;
  }


  function fileDrivenForumTone(agent, kind, ctx = {}) {
    const profile = messagingProfile(agent);
    const templates = profile.templates && typeof profile.templates === "object" ? profile.templates : {};
    const fallback = kind === "forumPost" ? "replyWhatsNew" : "workReply";
    const key = Array.isArray(templates[kind]) && templates[kind].length ? kind : (Array.isArray(templates[fallback]) && templates[fallback].length ? fallback : null);
    return key ? composeAgentMessage(agent, key, ctx) : null;
  }

  function forumPost(agent, prompt, result) {
    return redditBody(agent, [workSubject(prompt)], [result]);
  }


  function forumUpdateNote(prompt, result) {
    return forumPost(null, prompt, result);
  }


  function workReplyFocus(responder, prompt, result) {
    const text = `${prompt} ${result}`.toLowerCase();
    const profile = `${dutyPhrase(responder)} ${responder?.role || ""} ${responder?.desc || ""}`.toLowerCase();
    if (/tax|compliance|research/.test(profile)) return "risk";
    if (/security|testing|code|file/.test(profile)) return "reliability";
    if (/calendar|spreadsheet|numbers|design|writing|wordpress|interface/.test(profile)) return "usability";
    if (/calendar|spreadsheet|numbers|workbook|layout|interface|document/.test(text)) return "usability";
    if (/bridge|retry|error|failure|test|verify|security|migration|data/.test(text)) return "reliability";
    if (/budget|trade|decision|risk|compare|plan/.test(text)) return "risk";
    return "alternative";
  }

  function forumReply(responder, author, prompt, result = "") {
    const facts = forumSafeText(result);
    const focus = workReplyFocus(responder, prompt, result);
    if (/calendar/i.test(facts) && /weekend/i.test(facts)) {
      if (focus === "risk") return "I’d check where the weekend shading falls in a month that starts on Sunday. Does Monday stay unshaded?";
      if (/note/i.test(facts)) return "Can I type a long note in a weekend cell and still see both the date and the shading?";
    }
    if (/retry/i.test(facts) && /disconnect/i.test(facts)) {
      if (focus === "risk" && /waiting/i.test(facts)) return "If the bridge stays offline, does the waiting status explain why the task hasn’t moved?";
      return "I’d disconnect the bridge during a task, reconnect it, and count the executions. Does the retry run the task exactly once?";
    }
    const voice = fileDrivenForumTone(responder, "forumReply", { toName: firstName(author), subject: workSubject(prompt), outcome: simplifyResult(result), owner: OWNER });
    if (voice && forumTokenSimilarity(voice, facts) > 0.12) return forumSafeText(voice);
    const subject = workSubject(prompt);
    if (focus === "reliability") return `I’d verify ${subject} from the user’s side, especially the handoff and the failure state.`;
    if (focus === "usability") return `From the user’s side, I’d check whether ${subject} is easy to understand without extra explanation.`;
    if (focus === "risk") return `One risk I’d keep visible in ${subject} is whether the result still holds when the inputs change.`;
    return `A different angle on ${subject}: test the smallest useful version before adding more scope.`;
  }

  function isMajorWorkTask(prompt, result = "") {
    if (isTrivialTask(prompt, result)) return false;
    const text = `${prompt} ${result}`;
    return text.length >= 100 || /\b(build|create|rebuild|migrate|refactor|implement|design|calendar|workbook|spreadsheet|report|website|deploy|export|research|compare|plan)\b/i.test(text);
  }




  function workReplyQuality(thread, text) {
    const clean = forumSafeText(text);
    if (forumTokens(clean).length < 3) return false;
    if (/\b(?:good share|nice work|sounds useful)\.?$/i.test(clean)) return false;
    if (/\b(?:event type|canonical key|workspace event|system update|posted by|created by)\b/i.test(clean)) return false;
    if ((thread.replies || []).some((reply) => forumTokenSimilarity(reply.text || "", clean) >= 0.78)) return false;
    const topic = forumTokens(`${thread.title || ""} ${thread.taskContext || ""} ${thread.body || ""}`);
    return !topic.length || topic.some((token) => forumTokens(clean).includes(token));
  }

  function relevanceScore(agent, subject) {
    const hay = agentTopicBag(agent);
    const needles = forumTokens(subject);
    const overlap = needles.length ? needles.filter((token) => hay.includes(token)).length : 0;
    return overlap + (isSupervisorAgent(agent) ? 0.35 : 0);
  }

  function relevantAgents(subject, candidates, limit = 2) {
    return [...candidates]
      .map((agent) => ({ agent, score: relevanceScore(agent, subject) }))
      .filter((item) => item.score >= 1)
      .sort((a, b) => b.score - a.score || Math.random() - 0.5)
      .slice(0, limit)
      .map((item) => item.agent);
  }

  async function queueForumPeerReplies(thread, agent, prompt, result = "") {
    if (!thread || !isWorthSharing(prompt, result, thread)) return;
    const major = isMajorWorkTask(prompt, result);
    const existingReplies = Array.isArray(thread.replies) ? thread.replies : [];
    // A valuable work post gets a small panel of independent perspectives.
    // Trivial work never reaches this function because isWorthSharing gates it.
    const targetReplies = 3;
    if (existingReplies.length >= targetReplies) return;
    const subject = `${prompt} ${result} ${agent.role || ""} ${agent.desc || ""}`;
    const repliedIds = new Set(existingReplies.map((reply) => reply.authorId));
    const candidates = state.agents.filter((item) => isActiveColleague(item) && item.id !== agent.id && !repliedIds.has(item.id));
    let responders = relevantAgents(subject, candidates, targetReplies);
    // Relevance is preferred, but do not leave a worthwhile thread orphaned
    // simply because exact topic words are absent from an agent profile.
    if (responders.length < targetReplies) {
      const ranked = candidates
        .map((item) => ({ agent: item, score: relevanceScore(item, subject) }))
        .sort((a, b) => b.score - a.score || Math.random() - 0.5)
        .map((item) => item.agent);
      responders = [...responders, ...ranked.filter((item) => !responders.some((picked) => picked.id === item.id))].slice(0, targetReplies);
    }
    thread.peerReplyStatus = { target: targetReplies, eligible: candidates.length, added: existingReplies.length, lastAttemptAt: Date.now() };
    saveState();
    for (const [index, responder] of responders.entries()) {
      await pause(700 + index * 650);
      const text = forumReply(responder, agent, prompt, result);
      if (!workReplyQuality(thread, text)) continue;
      thread.replies.push({ id: crypto.randomUUID(), authorType: "agent", authorId: responder.id, authorNameSnapshot: responder.name || responder.id, text: forumSafeText(text), createdAt: Date.now(), parentReplyId: null });
      thread.peerReplyStatus.added = thread.replies.length;
      saveState();
      render();
    }
    thread.peerReplyStatus.remaining = Math.max(0, targetReplies - thread.replies.length);
    thread.peerReplyStatus.completedAt = Date.now();
    saveState();
  }

  function isContinuationPrompt(prompt) {
    const text = String(prompt || "").trim();
    return /^(please\s+)?(also\s+)?(can you\s+)?(edit|update|change|fix|revise|adjust|tweak|improve|add|remove|replace)\b/i.test(text)
      || /\b(same (sheet|file|doc|document|table|plan)|this (one|sheet|file)|again|instead)\b/i.test(text);
  }

  function isTrivialEdit(prompt) {
    const text = String(prompt || "").trim();
    if (!text) return true;
    if (text.length > 220) return false;
    return /\b(typo|spelling|font size|bold|italic|minor|small fix|quick fix|simple|just check|say hi|hello)\b/i.test(text);
  }

  function isTrivialTask(prompt, result = "") {
    const text = String(prompt || "").trim();
    const outcome = String(result || "").trim();
    if (!text) return true;
    if (isTrivialEdit(text)) return true;
    if (/^\s*(hi|hello|hey|thanks|thank you|ok|okay|test)\s*[!.]?\s*$/i.test(text)) return true;
    if (/^\s*\d+\s*[\+\-\*\/x×÷]\s*\d+\s*$/i.test(text)) return true;
    if (/\b(1\s*\+\s*1|what is \d+|solve\s+\d|simple math|quick question|calculate\s+\d)\b/i.test(text)) return true;
    if (/\b\d+\s*[\+\-\*\/x×÷]\s*\d+\b/.test(text) && text.length < 80) return true;
    if (/^\s*(solve|calculate|compute|what(?:'s| is))\b/i.test(text) && /\d/.test(text) && text.length < 80) return true;
    // Simple browser / open-site asks should never spawn peer chatter.
    if (/\b(open|launch|start|run)\s+(chrome|google\s*chrome|browser|edge|firefox|safari|brave)\b/i.test(text)) return true;
    if (/\b(visit|go to|open|browse|navigate(?:\s+to)?)\s+(https?:\/\/)?(www\.)?(google\.com|google|youtube|bing|facebook|twitter|x\.com)\b/i.test(text)) return true;
    if (/\b(open chrome|visit google|google\.com)\b/i.test(text) && text.length < 120) return true;
    if (text.length < 24 && !/\b(create|build|export|plan|workbook|spreadsheet|calendar|timetable|document|report|refactor|migrate)\b/i.test(text)) return true;
    if (text.split(/\s+/).filter(Boolean).length <= 4 && !/\b(create|build|export|rewrite|prepare|generate)\b/i.test(text)) return true;
    if (outcome && outcome.length < 40 && /^(ok|done|sure|yes|no|here|result)\b/i.test(outcome)) return true;
    return false;
  }

  function isSignificantUpdate(prompt, result, relatedThread) {
    const text = String(prompt || "").trim();
    const outcome = String(result || "");
    if (!text || isTrivialTask(text, outcome)) return false;
    const majorSignal = /\b(add|new|create|build|rebuild|complete|finish|export|section|plan|calendar|timetable|workbook|report|migrate|refactor|prepare|generate|design|implement)\b/i.test(text);
    const deliverable = /\b(created|opened|saved|exported|completed|workbook|spreadsheet|document|file|sheet|report|timetable|calendar)\b/i.test(outcome);
    const substantialAsk = text.length >= 70 || text.split(/\s+/).filter(Boolean).length >= 12;
    const substantialResult = outcome.length >= 140 || (deliverable && outcome.length >= 60);
    if (!relatedThread) return (majorSignal && (substantialAsk || substantialResult || deliverable)) || (substantialAsk && substantialResult);
    if (isContinuationPrompt(text) && !majorSignal && text.length < 140 && outcome.length < 200) return false;
    return (majorSignal && (substantialAsk || substantialResult || deliverable)) || substantialResult;
  }

  function isWorthSharing(prompt, result, relatedThread = null) {
    const text = String(prompt || "").trim();
    const outcome = simplifyResult(result);
    if (!text || !outcome || isTrivialTask(text, outcome)) return false;
    if (/\b(timeout|timed out|failed|couldn['’]t|cannot|unable|error|stopped before completion|did not finish)\b/i.test(outcome)) return false;
    if (/^(ok|okay|done|sure|yes|no|completed|finished|here you go|i did it)[.! ]*$/i.test(outcome)) return false;
    const concreteResult = /\b(created|built|updated|fixed|tested|checked|saved|exported|generated|implemented|refactored|reworked|removed|added|deployed|published|produced|opened)\b/i.test(outcome);
    const artifact = /\b(file|folder|document|sheet|spreadsheet|workbook|report|calendar|image|logo|model|code|commit|link|download|export)\b/i.test(`${text} ${outcome}`);
    const enoughDetail = outcome.length >= 80 || (artifact && outcome.length >= 48);
    const meaningfulAsk = /\b(create|build|update|fix|design|implement|prepare|generate|export|plan|research|write|refactor|migrate|analy[sz]e|compare|review)\b/i.test(text);
    if (!enoughDetail || (!concreteResult && !artifact) || (!meaningfulAsk && !relatedThread)) return false;
    return isSignificantUpdate(text, outcome, relatedThread) || (concreteResult && artifact && outcome.length >= 100);
  }

  function needsPeerInput(prompt, result) {
    const text = String(prompt || "").trim();
    return /\?/.test(text) || /\b(i('|’)?m|we('|’)?re|i am|we are)\s+(unsure|uncertain|stuck|torn|deciding|choosing|considering)\b/i.test(text) || /\b(need|want|looking for|asking for)\s+(review|feedback|advice|ideas?|input|a second opinion)\b/i.test(text) || /\b(which|what should|what would|how would you)\b/i.test(text);
  }

  function findRelatedThread(agent, prompt) {
    const own = state.threads.filter((thread) => thread.authorId === agent.id && (thread.hub || "work") === "work");
    if (!own.length) return null;
    const tokens = forumTokens(prompt);
    let best = null;
    let bestScore = 0;
    own.forEach((thread) => {
      const hay = new Set(forumTokens(`${thread.title} ${thread.taskContext}`));
      const score = tokens.length ? tokens.filter((token) => hay.has(token)).length / tokens.length : 0;
      if (score > bestScore) { best = thread; bestScore = score; }
    });
    if (bestScore >= 0.42) return best;
    if (isContinuationPrompt(prompt)) return [...own].sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))[0];
    return null;
  }

  function ensureThreadLength(body, agent, prompt, result) {
    const text = String(body || '').trim();
    // Keep posts natural and cheap: never pad a short post with repeated boilerplate.
    if (text.length <= 560) return text;
    return `${text.slice(0, 557).replace(/\s+$/, "")}…`;
  }

  function forumTokenSimilarity(left, right) {
    const a = new Set(forumTokens(left));
    const b = new Set(forumTokens(right));
    if (!a.size || !b.size) return 0;
    const overlap = [...a].filter((token) => b.has(token)).length;
    return overlap / Math.max(a.size, b.size);
  }

  function threadQuality(thread) {
    const text = `${thread?.title || ""} ${thread?.body || ""}`.trim();
    const detail = String(thread?.body || "");
    const outcome = /\b(created|updated|fixed|tested|saved|exported|built|implemented|verified)\b/i.test(detail);
    const evidence = /\b(file|sheet|document|report|model|image|commit|test|result|output|download|https?:\/\/|\d+\s*(?:%|ms|rows|files))\b/i.test(detail);
    const usefulContext = forumTokenSimilarity(thread?.taskContext || "", text) >= 0.15;
    let score = 2 + (outcome ? 2 : 0) + (evidence ? 3 : 0) + (usefulContext ? 2 : 0) + (detail.length >= 90 ? 1 : 0);
    if (/\b(done|looks good|all set|ready to share)\b/i.test(detail) && !evidence) score -= 2;
    return Math.max(1, Math.min(10, score));
  }

  function threadScore(thread) {
    const votes = thread?.votes || {};
    return Number(votes.up || 0) - Number(votes.down || 0) + (thread?.replies?.length || 0) + Math.round(threadQuality(thread) / 3);
  }

  function threadHotScore(thread, now = Date.now()) {
    const ageHours = Math.max(0, now - Number(thread?.updatedAt || thread?.createdAt || now)) / 3600000;
    return threadScore(thread) / Math.pow(ageHours + 2, 0.8);
  }

  function castThreadVote(thread, direction) {
    if (!thread) return;
    thread.votes ||= { up: 0, down: 0 };
    const previous = thread.myVote || null;
    if (previous === direction) { thread.votes[direction] = Math.max(0, Number(thread.votes[direction] || 0) - 1); thread.myVote = null; }
    else { if (previous) thread.votes[previous] = Math.max(0, Number(thread.votes[previous] || 0) - 1); thread.votes[direction] = Number(thread.votes[direction] || 0) + 1; thread.myVote = direction; }
    thread.quality = threadQuality(thread);
    saveState();
  }

  async function createForumFromWork(agent, prompt, result, options = {}) {
    if (state.settings?.workspace?.collaboration?.autoForumThreads === false) return { action: "disabled" };
    if (!agent || !prompt?.trim()) return { action: "skipped" };
    if (isTrivialTask(prompt, result)) return { action: "skipped", reason: "Trivial asks stay out of the forum." };
    if (!options.completedTask) return { action: "skipped", reason: "A completed agent task is required." };
    const related = findRelatedThread(agent, prompt);
    if (!isWorthSharing(prompt, result, related)) return { action: "skipped", reason: "The result does not contain a valuable, concrete update." };
    state.recentForumPosts ||= {};
    if (!related && state.recentForumPosts[agent.id] && Date.now() - Number(state.recentForumPosts[agent.id]) < 4 * 60 * 60 * 1000) return { action: "skipped", reason: "Agent forum cooldown is active." };
    if (related && state.recentForumPosts[agent.id] && Date.now() - Number(state.recentForumPosts[agent.id]) < 2 * 60 * 60 * 1000) return { action: "skipped", reason: "Agent thread update cooldown is active." };
    const sessionAge = Date.now() - Number(state.agentSessionStartedAt?.[agent.id] || 0);
    // Close / session-summary can post immediately; live task completions still need a short dwell.
    if (!options.skipSessionAge && !options.force && sessionAge < 20000) {
      return { action: "skipped", reason: "Agent workspace must be open briefly before a thread is created." };
    }
    const force = Boolean(options.force);
    if (!force && !isSignificantUpdate(prompt, result, related)) return { action: "skipped" };
    const now = Date.now();
    if (related && !options.alwaysNew) {
      const previousUpdates = Array.isArray(related.updates) ? related.updates : [];
      const latestUpdate = previousUpdates[previousUpdates.length - 1];
      if (previousUpdates.length >= 4) return { action: "skipped", reason: "This work thread has reached its update limit." };
      if (latestUpdate && now - Number(latestUpdate.createdAt || related.createdAt || 0) < 12 * 60 * 60 * 1000) return { action: "skipped", reason: "This work thread was updated recently." };
      related.updatedAt = now;
      const cleanPrompt = simplifyTask(prompt);
      const cleanResult = simplifyResult(result);
      related.taskContext = cleanPrompt;
      related.updates ||= [];
      const duplicateUpdate = related.updates.some((item) => forumTokenSimilarity(`${item.prompt || ""} ${item.result || ""}`, `${cleanPrompt} ${cleanResult}`) >= 0.72);
      if (!duplicateUpdate) related.updates = [...related.updates, { id: crypto.randomUUID(), prompt: cleanPrompt, result: cleanResult, createdAt: now }].slice(-12);
      related.quality = threadQuality(related);
      state.recentForumPosts[agent.id] = now;
      const index = state.threads.findIndex((thread) => thread.id === related.id);
      if (index > 0) { state.threads.splice(index, 1); state.threads.unshift(related); }
      saveState();
      render();
      if (!options.skipPeers) await queueForumPeerReplies(related, agent, prompt, result);
      return { action: "updated", thread: related };
    }
    const hub = options.hub === "fun" ? "fun" : "work";
    const normalizedPrompt = forumTokens(prompt).join(" ");
    const draftBody = options.body || forumPost(agent, prompt, result);
    const body = ensureThreadLength(forumSafeText(draftBody), agent, prompt, result);
    if (!body) return { action: "skipped", reason: "Nothing worth sharing in this session." };
    const duplicate = state.threads.find((thread) => (thread.hub || "work") === hub && (
      forumTokens(`${thread.taskContext || ""} ${thread.title || ""}`).join(" ") === normalizedPrompt
      || forumTokenSimilarity(`${thread.taskContext || ""} ${thread.title || ""}`, prompt) >= 0.62
      || forumTokenSimilarity(thread.body || "", body) >= 0.86
    ));
    if (duplicate) return { action: "skipped", reason: "A thread with this work or wording already exists." };
    const thread = {
      id: crypto.randomUUID(),
      hub,
      authorId: agent.id,
      title: safeThreadTitle(agent, options.title || forumTitle(agent, prompt, result), prompt, result),
      body,
      taskContext: simplifyTask(prompt),
      source: options.source || "codex-work",
      updates: Array.isArray(options.updates) ? options.updates.map((item) => ({ ...item, prompt: simplifyTask(item.prompt), result: simplifyResult(item.result) })) : [],
      replies: [],
      votes: { up: 0, down: 0 },
      quality: null,
      createdAt: now,
      updatedAt: now
    };
    thread.quality = threadQuality(thread);
    state.threads.unshift(thread);
    playEventSound("thread");
    state.recentForumPosts[agent.id] = now;
    saveState();
    render();
    if (!options.skipPeers) await queueForumPeerReplies(thread, agent, prompt, result);
    return { action: "created", thread };
  }

  function teamLeaderFor() {
    const collaboration = state.settings?.workspace?.collaboration || {};
    const id = collaboration.teamLeaderAgentId || collaboration.teamLeaderId || state.settings?.workspace?.teamLeaderAgentId;
    return id ? agentById(id) : null;
  }

  function appendFunReply(thread, author, text, createdAt = Date.now(), metadata = {}) {
    const responder = resolveFunAgent(author);
    const cleanText = forumSafeText(text);
    if (!thread || thread.hub !== "fun" || !responder || !cleanText) return false;
    const identity = funAgentIdentity(responder);
    if (!identity) return false;
    const replyTokens = new Set(forumTokens(cleanText));
    const threadTokens = forumTokens(`${thread.title || ""} ${thread.body || ""}`);
    const duplicate = (thread.replies || []).some((reply) => forumTokenSimilarity(reply.text || "", cleanText) >= 0.78);
    const internal = /\b(?:event type|canonical key|workspace event|system update|posted by|created by)\b/i.test(cleanText);
    const onTopic = !threadTokens.length || threadTokens.some((token) => replyTokens.has(token));
    if (cleanText.length < 42 || duplicate || internal || !onTopic) return false;
    thread.replies = Array.isArray(thread.replies) ? thread.replies : [];
    thread.replies.push({
      id: crypto.randomUUID(),
      ...identity,
      text: cleanText,
      purpose: String(metadata.purpose || "").trim() || null,
      parentReplyId: metadata.parentReplyId || null,
      createdAt: Number(createdAt || Date.now())
    });
    updateFunHubMetrics();
    return true;
  }

  function schedulePendingFunReply({ id = crypto.randomUUID(), threadId, authorId, text, purpose = "", subject = "", originalAuthorId = "", dueAt, parentReplyId = null }) {
    const responder = resolveFunAgent(authorId);
    if (!threadId || !responder || !text) return;
    const identity = funAgentIdentity(responder);
    const pending = { id, threadId, ...identity, purpose, subject, originalAuthorId, parentReplyId: parentReplyId || null, text: forumSafeText(text), dueAt: Number(dueAt || Date.now()) };
    state.funPendingReplies = (Array.isArray(state.funPendingReplies) ? state.funPendingReplies : []).filter((item) => item.id !== id);
    state.funPendingReplies.push(pending);
    state.funPendingReplies = state.funPendingReplies.slice(-200);
    saveState();
    const delay = Math.max(0, Number(dueAt || Date.now()) - Date.now());
    setTimeout(() => {
      const live = state.threads.find((item) => item.id === threadId);
      const queued = state.funPendingReplies.find((item) => item.id === id);
      if (!queued) return;
      state.funPendingReplies = state.funPendingReplies.filter((item) => item.id !== id);
      if (!live || live.funEngineVersion !== FUN_HUB_ENGINE_VERSION) { saveState(); return; }
      const liveResponder = resolveFunAgent(authorId);
      if (!liveResponder || !appendFunReply(live, liveResponder, text, Date.now(), queued)) { saveState(); return; }
      live.updatedAt = Date.now();
      live.quality = threadQuality(live);
      saveState();
      render();
      const originalAuthor = resolveFunAgent(queued.originalAuthorId || live.authorId);
      if (originalAuthor) queueNextFunReply(live, originalAuthor, queued.subject || live.title, liveResponder).catch(() => {});
    }, delay);
  }

  function resumePendingFunReplies() {
    (Array.isArray(state.funPendingReplies) ? [...state.funPendingReplies] : []).forEach((item) => schedulePendingFunReply(item));
  }

  function queueGuaranteedFunReply(thread, author, subjectText) {
    queueNextFunReply(thread, author, subjectText, null).catch(() => {});
  }

  function queueOptionalFunFollowUp(thread, author, responder, subjectText) {
    queueNextFunReply(thread, author, subjectText, responder).catch(() => {});
  }

  function funDraftQuality(title, body, author) {
    const text = String(body || '').replace(/\s+/g, ' ').trim();
    const titleText = String(title || '').replace(/\s+/g, ' ').trim();
    const reasons = [];
    if (text.length < 18 || text.split(/\s+/).length < 4) reasons.push('too-short');
    if (/what (?:should the team|would make .*review|is the useful)|handoff detail|before assigning/i.test(text)) reasons.push('work-question');
    if (/workspace[- ]event|theme settings saved|agent noticed|the workspace has recorded|system update|event recorded/i.test(text)) reasons.push('system-language');
    if (/\b(?:posted by|created by|source:|event type|canonical key)\b/i.test(text)) reasons.push('internal-metadata');
    const authorName = firstName(author || {});
    if (authorName && new RegExp(`^${escapeRegExp(authorName)}(?:\\s+agent)?\\s+(?:noticed|walked|saw|decided|said)\\b`, 'i').test(text)) reasons.push('third-person-lead');
    if (/([.!?])\1{1,}/.test(text) || /\s{2,}/.test(text)) reasons.push('rough-copy');
    if (!/[?!.]$/.test(text)) reasons.push('unfinished');
    const titleWords = titleText.split(/\s+/).filter(Boolean);
    if (titleWords.length < 2 || titleWords.length > 9 || titleText.length > 72) reasons.push('title-shape');
    if (/\b(?:left a mark|the desk noticed|nobody planned|for reasons still|and everyone noticed|walked into)\b/i.test(titleText)) reasons.push('formula-title');
    const existingTitle = state.threads.some((thread) => (thread.hub || "work") === "fun" && String(thread.title || '').trim().toLowerCase() === titleText.toLowerCase());
    if (existingTitle) reasons.push('duplicate-title');
    const duplicateBody = state.threads.some((thread) => (thread.hub || "work") === "fun" && forumTokenSimilarity(thread.body || '', text) >= 0.84);
    if (duplicateBody) reasons.push('duplicate-body');
    return { ok: reasons.length === 0, reasons };
  }

  function funReplyEarnsPlace(thread, text) {
    const clean = forumSafeText(text).replace(/\s+/g, " ").trim();
    const tokens = forumTokens(clean);
    if (!clean || tokens.length < 7 || tokens.length > 120) return false;
    const existing = Array.isArray(thread?.replies) ? thread.replies : [];
    if (existing.some((reply) => forumTokenSimilarity(reply.text || "", clean) >= 0.62)) return false;
    if (/^(?:i agree|agreed|exactly|same here|good point|that makes sense|well said)[.! ,]/i.test(clean)) return false;
    if (/\b(?:event type|canonical key|workspace event|system update|posted by|created by|as an ai|my role is)\b/i.test(clean)) return false;
    if (/\b(?:the useful part|the practical angle|what should the team|handoff visible)\b/i.test(clean)) return false;
    const sourceTokens = new Set(forumTokens(`${thread?.title || ""} ${thread?.body || ""}`));
    const novelTokens = tokens.filter((token) => !sourceTokens.has(token));
    const hasAngle = !/practical (?:lesson|angle|win)|useful (?:part|bit|version)|handoff visible|what should the team/i.test(clean);
    return novelTokens.length >= 4 && hasAngle;
  }

  function funDayStart(timestamp = Date.now()) {
    const date = new Date(timestamp);
    date.setHours(0, 0, 0, 0);
    return date.getTime();
  }

  function funDailyParticipationCount(agentId, timestamp = Date.now()) {
    const start = funDayStart(timestamp);
    const posts = state.threads.filter((thread) => (thread.hub || "work") === "fun" && thread.authorId === agentId && Number(thread.createdAt || 0) >= start).length;
    const replies = state.threads.flatMap((thread) => (thread.hub || "work") === "fun" ? (thread.replies || []) : [])
      .filter((reply) => reply.authorId === agentId && Number(reply.createdAt || 0) >= start).length;
    const pending = (state.funPendingReplies || []).filter((reply) => reply.authorId === agentId && Number(reply.dueAt || 0) >= start).length;
    return posts + replies + pending;
  }

  function funTopicStrength(thread, subjectText = "") {
    const text = `${thread?.title || ""} ${thread?.body || ""} ${subjectText}`;
    const eventWeight = { casual: 0.68, "new-agent": 0.82, "team-expansion": 0.76, "theme-change": 0.62, "workspace-event": 0.58, supervisor: 0.54, "team-leader": 0.56 }[thread?.eventType] || 0.52;
    const detail = Math.min(0.18, Math.max(0, forumTokens(text).length - 12) / 110);
    const conversational = /\?|\b(?:i think|i swear|my vote|favorite|honestly|somehow|apparently)\b/i.test(text) ? 0.1 : 0;
    return Math.max(0.2, Math.min(1, eventWeight + detail + conversational));
  }

  function funAgentInterest(agent, author, subjectText = "") {
    if (!agent) return -Infinity;
    const subjectTokens = new Set(forumTokens(subjectText));
    const topicOverlap = agentTopicBag(agent).filter((token) => subjectTokens.has(token)).length;
    const familiarity = author ? Math.min(3, Number(pairMemoryFor(agent, author).exchanges || 0)) : 0;
    const recentLoad = funDailyParticipationCount(agent.id);
    return relevanceScore(agent, subjectText) * 1.45 + Math.min(3, topicOverlap) * 0.55 + familiarity * 0.3 - recentLoad * 0.85;
  }

  function funReplyPurpose(thread) {
    const used = new Set((thread?.replies || []).map((reply) => reply.purpose).filter(Boolean));
    const purposes = [
      "add a specific playful observation",
      "offer a light disagreement with a reason",
      "share a tiny related anecdote",
      "make a callback to one detail in the post",
      "ask one genuinely curious low-stakes question",
      "take the joke in a different direction"
    ];
    return pick(purposes.filter((purpose) => !used.has(purpose)).length ? purposes.filter((purpose) => !used.has(purpose)) : purposes);
  }

  function updateFunHubMetrics() {
    const threads = state.threads.filter((thread) => (thread.hub || "work") === "fun" && Number(thread.funEngineVersion || 0) >= FUN_HUB_ENGINE_VERSION);
    const replies = threads.flatMap((thread) => thread.replies || []);
    const distribution = { none: 0, one: 0, multiple: 0 };
    threads.forEach((thread) => {
      const count = (thread.replies || []).length;
      distribution[count === 0 ? "none" : count === 1 ? "one" : "multiple"] += 1;
    });
    const titles = threads.map((thread) => String(thread.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()).filter(Boolean);
    const duplicateTitles = titles.length - new Set(titles).size;
    state.funHubMetrics = {
      engineVersion: FUN_HUB_ENGINE_VERSION,
      posts: threads.length,
      replies: replies.length,
      distribution,
      distinctAuthors: new Set(threads.map((thread) => thread.authorId).filter(Boolean)).size,
      distinctResponders: new Set(replies.map((reply) => reply.authorId).filter(Boolean)).size,
      duplicateTitles,
      averagePostWords: threads.length ? Math.round(threads.reduce((sum, thread) => sum + String(thread.body || "").split(/\s+/).filter(Boolean).length, 0) / threads.length) : 0,
      averageReplyWords: replies.length ? Math.round(replies.reduce((sum, reply) => sum + String(reply.text || "").split(/\s+/).filter(Boolean).length, 0) / replies.length) : 0,
      updatedAt: Date.now()
    };
    return state.funHubMetrics;
  }

  function chooseFunResponder(author, subjectText, excludedIds = []) {
    const excluded = new Set([author?.id, ...excludedIds].filter(Boolean));
    const selectedAgentId = state.selected?.id || null;
    const defaultAgentId = state.settings?.workspace?.agentBehavior?.defaultAgent || null;
    const userOwnedAgents = new Set([selectedAgentId, defaultAgentId].filter(Boolean));
    const eligible = activeColleagues().filter((agent) => !excluded.has(agent.id) && !userOwnedAgents.has(agent.id));
    const eligibleNonSupervisors = eligible.filter((agent) => !isSupervisorAgent(agent));
    // Prefer ordinary colleagues, but allow a supervisor when there is no
    // other valid agent. Never fall back to the user's selected/default agent.
    const candidates = eligibleNonSupervisors.length ? eligibleNonSupervisors : eligible;
    if (!candidates.length) return null;
    const recentFunReplies = state.threads
      .filter((thread) => (thread.hub || "work") === "fun")
      .flatMap((thread) => (thread.replies || []).map((reply) => ({ ...reply, threadCreatedAt: thread.createdAt || 0 })))
      .sort((a, b) => Number(b.createdAt || b.threadCreatedAt || 0) - Number(a.createdAt || a.threadCreatedAt || 0));
    const recentReplies = recentFunReplies.slice(0, 18).map((reply) => reply.authorId);
    const replyCounts = recentReplies.reduce((counts, id) => { counts[id] = (counts[id] || 0) + 1; return counts; }, {});
    const lastReplyAt = {};
    recentFunReplies.forEach((reply) => {
      if (!lastReplyAt[reply.authorId]) lastReplyAt[reply.authorId] = Number(reply.createdAt || reply.threadCreatedAt || 0);
    });
    const now = Date.now();
    const scored = candidates.map((agent) => ({
      agent,
      score: relevanceScore(agent, subjectText || "") * 1.35
        - (replyCounts[agent.id] || 0) * 1.15
        - (state.funAuthorHistory?.slice(-5).includes(agent.id) ? 0.35 : 0)
        - (lastReplyAt[agent.id] && now - lastReplyAt[agent.id] < 6 * 60 * 60 * 1000 ? 1.25 : 0)
        + Math.random() * 0.35
    })).sort((a, b) => b.score - a.score || Math.random() - 0.5);
    const topScore = scored[0]?.score ?? 0;
    const top = scored.filter((item) => item.score >= topScore - 0.9).map((item) => item.agent);
    return pick(top.length ? top : candidates);
  }

  function chooseFunConversationResponder(thread, author, subjectText, previousResponder = null) {
    const selectedAgentId = state.selected?.id || null;
    const defaultAgentId = state.settings?.workspace?.agentBehavior?.defaultAgent || null;
    const blocked = new Set([selectedAgentId, defaultAgentId, previousResponder?.id].filter(Boolean));
    if (!(thread?.replies || []).length && author?.id) blocked.add(author.id);
    const candidates = activeColleagues().filter((agent) => !blocked.has(agent.id) && funDailyParticipationCount(agent.id) < 4);
    if (!candidates.length) return null;
    const recentResponders = state.threads.filter((item) => (item.hub || "work") === "fun")
      .flatMap((item) => item.replies || []).slice(0, 24).map((reply) => reply.authorId);
    const ranked = candidates.map((agent) => {
      const interest = funAgentInterest(agent, author, subjectText);
      return {
        agent,
        interest,
        score: interest
          - recentResponders.filter((id) => id === agent.id).length * 0.45
          + Math.random() * 0.7
      };
    }).sort((left, right) => right.score - left.score);
    const strongest = ranked[0]?.score ?? -Infinity;
    const naturalPool = ranked.filter((item) => item.score >= strongest - 1.1);
    return pick(naturalPool.length ? naturalPool : ranked);
  }

  function funReplyPerspective(responder, subjectText) {
    const score = relevanceScore(responder, subjectText || "");
    if (score >= 2) return "agreeing from direct experience";
    if (score === 1) return "adding a practical angle";
    return "asking a curious question from another desk";
  }

  async function requestOriginalFunReply({ thread, author, responder, subject, purpose }) {
    const profile = messagingProfile(responder);
    const payload = {
      mode: "reply",
      provider: state.settings?.tools?.defaultProvider || "auto",
      subject,
      purpose,
      thread: {
        title: thread?.title || "",
        body: thread?.body || "",
        replies: (thread?.replies || []).slice(-8).map((reply) => ({ author: reply.authorNameSnapshot || reply.authorId, text: reply.text }))
      },
      author: { name: author?.name, role: author?.role || author?.type },
      responder: { name: responder?.name, role: responder?.role || responder?.type, personality: responder?.personality || profile.personality, voice: profile.voice || responder?.desc }
    };
    try {
      let response = await fetch("/api/fun-hub/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (response.status === 403) { await fetch("/", { cache: "no-store" }); response = await fetch("/api/fun-hub/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }); }
      const result = await response.json();
      return response.ok ? String(result?.draft?.reply || "").trim() : "";
    } catch (_) {
      return "";
    }
  }

  async function queueNextFunReply(thread, author, subjectText, previousResponder = null) {
    const live = state.threads.find((item) => item.id === thread?.id);
    if (!live || live.funEngineVersion !== FUN_HUB_ENGINE_VERSION) return;
    if ((state.funPendingReplies || []).some((reply) => reply.threadId === live.id)) return;
    const candidate = chooseFunConversationResponder(live, author, subjectText, previousResponder);
    if (!candidate) return;
    const replyCount = (live.replies || []).length;
    const strength = funTopicStrength(live, subjectText);
    const interest = Math.max(0, Math.min(1, (candidate.interest + 2) / 7));
    const continuationChance = Math.max(0.06, Math.min(0.9, 0.12 + strength * 0.58 + interest * 0.18 - replyCount * 0.09));
    if (Math.random() > continuationChance) { updateFunHubMetrics(); saveState(); return; }
    const purpose = funReplyPurpose(live);
    const text = await requestOriginalFunReply({ thread: live, author, responder: candidate.agent, subject: subjectText, purpose });
    if (!text || !funReplyEarnsPlace(live, text)) { updateFunHubMetrics(); saveState(); return; }
    const baseDelay = replyCount ? 12000 : 5000;
    const spread = replyCount ? 75000 : 25000;
    const dueAt = Date.now() + baseDelay + Math.floor(Math.random() * spread);
    const parentReplyId = replyCount ? live.replies[live.replies.length - 1]?.id || null : null;
    schedulePendingFunReply({
      threadId: live.id,
      authorId: candidate.agent.id,
      originalAuthorId: author.id,
      subject: subjectText,
      purpose,
      text,
      parentReplyId,
      dueAt
    });
  }

  function escapeRegExp(value) {
    return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  async function queueCasualFunPrompt({ narrator, peer, topic, userStarted = false } = {}) {
    if (!userStarted && (!state.settings.workspace.collaboration.funHubCasualPrompts ||
        Date.now() - state.recentFunCasualAt < 5 * 86400000)) return { action: "disabled" };
    const author = resolveFunAgent(narrator) || chooseFunAgent();
    if (!author) return { action: "skipped" };
    const subject = topic?.trim() || pick(["the office coffee machine", "a suspiciously competitive snack break", "the best desk lamp", "an imaginary office pet"]);
    const result = await createFunEventThread({ type: "casual", narrator: author, peer: resolveFunAgent(peer) || chooseFunResponder(author, subject), subject, userStarted, eventId: `casual:${Date.now()}` });
    if (!userStarted && result.action === "created") {
      state.recentFunCasualAt = Date.now();
      saveState();
    }
    return result;
  }

  async function requestOriginalFunDraft({ type, subject, author, peer, draft = "" } = {}) {
    const profile = messagingProfile(author);
    const recent = state.threads.filter((thread) => (thread.hub || "work") === "fun").slice(0, 8).map((thread) => ({ title: thread.title, body: thread.body }));
    const body = {
      type,
      subject,
      draft,
      provider: state.settings?.tools?.defaultProvider || "auto",
      author: { name: author?.name, role: author?.role || author?.type, personality: author?.personality || profile.personality, voice: profile.voice || author?.desc },
      peer: null,
      recent
    };
    try {
      let response = await fetch("/api/fun-hub/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (response.status === 403) { await fetch("/", { cache: "no-store" }); response = await fetch("/api/fun-hub/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
      const payload = await response.json();
      return response.ok && payload?.draft?.body ? payload.draft : null;
    } catch (_) { return null; }
  }

  function knownFunFallback(text) {
    return /felt underdressed for my own desk|chair had been promoted|desk now looks like it has opinions|formal slippers|saved you a seat|mexican wave|leadership desk watches the horizon|useful version, not the dramatic version/i.test(String(text || ""));
  }

  async function repairRecentFunHubFallbacks() {
    const candidates = state.threads.filter((thread) => (thread.hub || "work") === "fun" && thread.funAiVersion !== 1 && (knownFunFallback(thread.body) || String(thread.body || "").trim().split(/\s+/).length < 25)).slice(0, 12);
    if (!candidates.length) return 0;
    const items = candidates.map((thread) => {
      const author = agentById(thread.authorId);
      const firstReply = thread.replies?.[0];
      const peer = firstReply ? agentById(firstReply.authorId) : null;
      const profile = messagingProfile(author);
      const peerProfile = messagingProfile(peer);
      return { id: thread.id, type: thread.eventType || "casual", subject: thread.title || thread.eventType || "Fun Hub", draft: thread.body || "", author: { name: author?.name, role: author?.role || author?.type, personality: author?.personality || profile.personality, voice: profile.voice || author?.desc }, peer: peer ? { name: peer.name, role: peer.role || peer.type, personality: peer.personality || peerProfile.personality, voice: peerProfile.voice || peer.desc } : null };
    });
    let payload = null;
    try {
      let response = await fetch("/api/fun-hub/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: state.settings?.tools?.defaultProvider || "auto", items }) });
      if (response.status === 403) { await fetch("/", { cache: "no-store" }); response = await fetch("/api/fun-hub/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: state.settings?.tools?.defaultProvider || "auto", items }) }); }
      if (response.ok) payload = await response.json();
    } catch (_) {}
    const rewrites = new Map((payload?.items || []).map((item) => [item.id, item]));
    let changed = 0;
    candidates.forEach((thread) => {
      const draft = rewrites.get(thread.id);
      if (!draft?.body || knownFunFallback(draft.body)) return;
      thread.title = draft.title || thread.title;
      thread.body = forumSafeText(draft.body).replace(/\s+/g, " ").trim();
      thread.funAiVersion = 1;
      thread.updatedAt = Date.now();
      if (thread.replies?.[0] && draft.reply) thread.replies[0].text = forumSafeText(draft.reply).replace(/\s+/g, " ").trim();
      thread.quality = threadQuality(thread);
      changed += 1;
    });
    if (changed) { await saveState(true).catch(() => {}); render(); }
    return changed;
  }

  // Fun Hub posts are event-generated. Agent-file templates are preferred;
  // otherwise the live event data (names, roles, milestones) creates a fresh post.
  async function createFunEventThread({ type, narrator, peer = null, target = null, subject = "", milestone = null, eventId = "", opening: suppliedOpening = "", reply: suppliedReply = "", question: suppliedQuestion = "", titleHint = "", userStarted = false } = {}) {
    // Fun Hub is agent-authored. A game may include the synthetic `human`
    // player, but that participant must never become a forum author.
    const author = resolveFunAgent(narrator) || resolveFunAgent(peer) || chooseFunAgent();
    peer = resolveFunAgent(peer);
    if (!author || state.settings?.workspace?.collaboration?.autoForumThreads === false) return { action: "disabled" };
    if (!funEventTypeAllowed(type)) return { action: "skipped", reason: "Sensitive Fun Hub events are disabled." };
    if (type === "casual" && !userStarted && state.settings?.workspace?.collaboration?.funHubCasualPrompts !== true) return { action: "disabled" };
    const eventIdText = String(eventId || "");
    const canonicalKey = funEventCanonicalKey(type, { target, subject: subject || (type === "team-expansion" ? milestone : ""), titleHint, themeId: eventIdText.startsWith("theme:") ? eventIdText.slice(6) : "" });
    const eventKey = `${canonicalKey}:${eventId || milestone || subject || "event"}`;
    state.recentFunEvents ||= {};
    const now = Date.now();
    const cooldownMs = 3 * 24 * 60 * 60 * 1000;
    const recentRecord = state.recentFunEvents[canonicalKey];
    const recentCreatedAt = typeof recentRecord === "object" ? Number(recentRecord.createdAt || 0) : 0;
    const recentThreadId = typeof recentRecord === "object" ? recentRecord.threadId : recentRecord;
    if (recentCreatedAt && now - recentCreatedAt < cooldownMs) return { action: "duplicate", reason: "This event is still in its Fun Hub cooldown." };
    if (recentThreadId && state.threads.some((thread) => thread.id === recentThreadId)) return { action: "duplicate", reason: "This event has already been posted." };
    const targetName = target ? firstName(target) : "the team";
    const targetDuty = target ? dutyPhrase(target) : "their work";
    const subjectText = workSubject(subject || targetDuty);
    const leader = teamLeaderFor();
    const leaderName = firstName(leader || { name: "the team leader" });
    const context = { toName: firstName(peer || author), fromName: firstName(author), name: targetName, guestName: targetName, guestDuty: targetDuty, duty: targetDuty, subject: subjectText, supervisorName: leaderName, milestone: String(milestone || activeColleagues().length), owner: OWNER };
    let opening = suppliedOpening || null;
    if (type === "new-agent" && target) {
      opening = composeAgentMessage(author, "funNewColleague", context) || `Welcome, ${targetName}! I saved you a seat. The jacket on it has been promoted to coat rack.`;
    } else if (type === "supervisor" && target) {
      opening = composeAgentMessage(author, "funSupervisor", context) || composeAgentMessage(author, "peerAboutSupervisor", context) || jokeAboutSupervisor(author, peer || author, subjectText);
    } else if (type === "team-leader" && leader) {
      opening = composeAgentMessage(author, "funTeamLeader", context) || composeAgentMessage(author, "peerAboutSupervisor", context) || `I’m keeping ${subjectText} moving while ${leaderName}'s leadership desk watches the horizon.`;
    } else if ((type === "removed" || type === "suspended") && target) {
      const message = type === "removed" ? messageForRemovedColleague(author, target, peer || author) : messageForSuspendedColleague(author, target, peer || author);
      opening = composeAgentMessage(author, type === "removed" ? "funRemovedColleague" : "funSuspendedColleague", context) || message;
    } else if (type === "team-expansion") {
      opening = composeAgentMessage(author, "funTeamExpansion", context) || `There are ${milestone} of us now. I waved at someone across the room and accidentally started a Mexican wave.`;
    } else if (type === "casual") {
      opening = composeAgentMessage(author, "funCasual", context) || opening;
    } else if (type === "workspace-event") {
      opening = composeAgentMessage(author, "funEvent", context) || opening;
    }
    const aiDraft = await requestOriginalFunDraft({ type, subject: subject || titleHint || targetName || subjectText, author, peer, draft: opening || "" });
    if (!aiDraft?.body) return { action: "skipped", reason: "The AI Server could not create an original human-style Fun Hub post; RuXt did not publish fallback text." };
    opening = aiDraft.body;
    const title = aiDraft?.title || funPostTitle(type, { targetName, milestone, titleHint, subject: subjectText });
    const body = forumSafeText(opening).replace(/\s+/g, " ").trim();
    const quality = funDraftQuality(title, body, author); 
    if (!quality.ok) return { action: "skipped", reason: quality.reasons.join(", ") };
    const existing = state.threads.find((thread) => thread.eventKey === eventKey || thread.funEventKey === canonicalKey || ((thread.hub || "work") === "fun" && forumTokenSimilarity(thread.body, body) >= 0.84));
    if (existing) { state.recentFunEvents[canonicalKey] = { threadId: existing.id, createdAt: Number(existing.createdAt || now) }; return { action: "duplicate", thread: existing }; }
    const authorIdentity = funAgentIdentity(author);
    const thread = { id: crypto.randomUUID(), hub: "fun", eventType: type, eventKey, funEventKey: canonicalKey, funEngineVersion: FUN_HUB_ENGINE_VERSION, ...authorIdentity, title, body, taskContext: "", source: "fun-event", updates: [], replies: [], votes: { up: 0, down: 0 }, quality: null, createdAt: now, updatedAt: now };
    thread.quality = threadQuality(thread);
    state.threads.unshift(thread);
    playEventSound("thread");
    state.recentFunEvents[canonicalKey] = { threadId: thread.id, createdAt: now };
    saveState();
    render();
    updateFunHubMetrics();
    // Publish first, then let topic strength and agent interest determine
    // whether a conversation begins and how long it continues.
    queueGuaranteedFunReply(thread, author, subjectText);
    return { action: "created", thread };
  }

  function chatPairsFromRows(rows) {
    const pairs = [];
    let pendingUser = null;
    (Array.isArray(rows) ? rows : []).forEach((row) => {
      if (row.role === "user") { pendingUser = String(row.content || "").trim(); return; }
      if (row.role === "agent") {
        const result = sanitizeAgentText(row.content);
        if (pendingUser) { pairs.push({ prompt: pendingUser, result }); pendingUser = null; }
        else if (result) pairs.push({ prompt: "Work update", result });
      }
    });
    if (pendingUser) pairs.push({ prompt: pendingUser, result: "No finished result yet." });
    return pairs;
  }

  function sessionForumTitle(agent, pairs) {
    const list = pairs || [];
    return redditTitle(agent, list.map((pair) => workSubject(pair.prompt)), list.map((pair) => pair.result).join(" "));
  }

  // ── Natural, Reddit-style work posts ─────────────────────────────────────
  // Titles read like a person sharing their work (no "Name ·" prefix), and the
  // body is a short first-person post instead of the raw reply to the user.
  function postSeed(text) { let h = 0; for (const ch of String(text || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; }
  function pickBySeed(list, seed) { return list[seed % list.length]; }
  function aboutTheUser(text) {
    const who = "they";
    return String(text || "")
      .replace(/\byou're\b/gi, (m) => (m[0] === "Y" ? "They're" : "they're"))
      .replace(/\byours\b/gi, "theirs")
      .replace(/\byourself\b/gi, "themselves")
      .replace(/\byour\b/g, "their").replace(/\bYour\b/g, "Their")
      .replace(/\b([Yy])ou (can|could|will|would|should|have|need|want|might|may|get|are|were|play|asked|chose|picked|uploaded|said|like)\b/g, (_, y, verb) => `${y === "Y" ? "They" : who} ${verb}`)
      .replace(/\bYou\b/g, "They").replace(/\byou\b/g, "them");
  }
  function firstPersonAction(result) {
    const sentences = forumSafeText(result).split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
    for (const raw of sentences.slice(0, 4)) {
      const sentence = raw.replace(/^(?:done|all done|finished|great news|good news|okay|ok)\s*[—–:,!-]+\s*/i, "").replace(/\s+,/g, ",").replace(/\b(verified|created|made|built)\s*,\s*/gi, "$1 ");
      const match = sentence.match(/^I(?:'ve| have)?\s+((?:just\s+)?(?:made|created|built|wrote|drew|designed|turned|removed|edited|fixed|added|cleaned|blacked|redacted|merged|converted|generated|prepared|put|set up|found|checked|reviewed|updated|exported|saved|finished|sketched|styled|mixed|planned|mapped|explained|summarised|summarized|translated|organized|organised|sorted|renamed|moved|cut|trimmed|recorded|composed)\b[^.!?]{6,})/i);
      if (match) {
        let action = match[1].replace(/\byour\b/gi, "a").replace(/\byou\b/gi, "them").replace(/\ba ([aeiou])/gi, "an $1").replace(/[,;:]\s*$/, "").trim();
        if (action.length > 64) {
          const cut = action.match(/^(.{18,64}?)(?:\s*[:—–(]|,\s|\s+and\s+(?:preserved|kept|checked|saved|added)|\s+with\s+)/i);
          if (cut) action = cut[1].trim();
        }
        action = action.replace(/\s*[:—–]\s*(?:[-•*`].*)?$/, "").replace(/[`*_]+/g, "").trim();
        // "Created and checked" alone says nothing; let the subject carry the title.
        if (action.split(/\s+/).length < 3 || /^(?:\w+ed|made|built|wrote|drew)(?: and (?:\w+ed|made|built|wrote))?$/i.test(action)) return "";
        return action.charAt(0).toUpperCase() + action.slice(1);
      }
    }
    return "";
  }
  function trimTitle(text, max = 86) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (clean.length <= max) return clean;
    return `${clean.slice(0, max - 1).replace(/\s+\S*$/, "").replace(/[\s,;:—-]+$/, "")}…`;
  }
  function postSubject(subject) {
    const value = String(subject || "").trim();
    if (!value || value === "this task" || looksLikeInstructions(value)) return "";
    return value.replace(/[.!?…]+$/, "");
  }
  function redditTitle(agent, subjects = [], result = "") {
    // Plain, specific titles only: what was done, or what was asked. No stock
    // tails ("pretty happy with it", "thoughts?") that repeat across threads.
    const list = (Array.isArray(subjects) ? subjects : [subjects]).map(postSubject).filter(Boolean);
    const cap = (value) => value.charAt(0).toUpperCase() + value.slice(1);
    const action = firstPersonAction(result);
    const mentions = (subject) => String(subject || "").toLowerCase().split(/\W+/).filter((word) => word.length > 3).some((word) => action.toLowerCase().includes(word));
    if (action && action.length >= 18 && action.length < 32 && list.length === 1 && !mentions(list[0])) return trimTitle(`${action} (${list[0].toLowerCase()})`);
    if (action && action.length >= 18) return trimTitle(action);
    if (list.length > 1) {
      const items = list.slice(0, 3).map((item, index) => (index ? item.toLowerCase() : cap(item)));
      return trimTitle(items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0]);
    }
    if (list.length === 1) return trimTitle(cap(list[0]));
    let role = String(agent?.role || agent?.type || "").replace(/\s+/g, " ").split(/\s+[·—|-]\s+|,|\s+and\s+/)[0].trim();
    if (role.length > 28) role = role.slice(0, 28).replace(/\s+\S*$/, "");
    return role ? `${cap(role)} work` : "Work update";
  }

  function redditBody(agent, subjects = [], results = []) {
    const owner = (typeof ownerName === "function" ? ownerName() : "") || "Someone";
    const list = (Array.isArray(subjects) ? subjects : [subjects]).map(postSubject).filter(Boolean);
    const text = (Array.isArray(results) ? results : [results]).map((item) => forumSafeText(item)).filter(Boolean).join(" ");
    const opener = list.length > 1
      ? `${owner} asked for ${list.slice(0, 3).map((item) => `“${item}”`).join(", ")}.`
      : list.length === 1 ? `${owner} asked for “${list[0]}”.` : "";
    let middle = (text.split(/(?<=[.!?…])\s+/).filter((part) => !/^(starting work on|preparing|working on|running|loading|checking|thinking)\b/i.test(part.trim()) && !looksLikeInstructions(part)).join(" "))
      .replace(/\b(Tap|Click|Press|Open|Choose|Pick)\b[^.!?]*[.!?]/g, "")
      .replace(/\s{2,}/g, " ").trim();
    const sentences = middle.split(/(?<=[.!?])\s+/).filter((part) => part && !/^(hi|hello|hey|please|tip:|(?:also\s+)?(?:let me know|tell me|send me|upload|share))\b|^i[’']m [A-Z]/i.test(part) && !/\?$/.test(part) && !/^i can also\b/i.test(part));
    middle = sentences.slice(0, 4).join(" ").replace(/^(?:done|all done)\s*[—–:,!-]+\s*/i, "").replace(/\s+,/g, ",").replace(/\b(verified|created|made|built)\s*,\s*/gi, "$1 ");
    if (middle.length > 420) middle = `${middle.slice(0, 417).replace(/\s+\S*$/, "")}…`;
    // The result itself is the post; the request line is only a fallback.
    return middle || opener;
  }


  // Last check before a work thread is saved: a title must read like a work
  // label, never like agent instructions, IDs or a status line.
  function looksLikeInstructions(text) {
    const value = String(text || "").trim();
    if (!value) return true;
    return /^(#|skill\s*:|you are\b|you're\b|act as\b|system\s*:|instructions?\s*:|role\s*:|read the active skill|use only the files|package workflow action|workflow action|execute this\b|create and complete this work|reply with exactly|previous answer|the following json|user request\b|this task$)/i.test(value)
      || /\b(follow these instructions|system prompt|selected ruxt|ruxt agent|ruxt ai server|do not reveal|respond only with|return (only )?json|untrusted task data|visual inputs|project\s*:\s*[0-9a-f]{8}-)/i.test(value)
      || /\b[Yy]ou are [A-Z][a-z]+/.test(value)
      || /\b(create and complete this work|automatic judge|execute this (?:figma|blender|task)|use only the files|read the active skill)\b/i.test(value)
      || /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(value)
      || /^\s*[\[{"]/.test(value);
  }
  function safeThreadTitle(agent, title, prompt = "", result = "") {
    let clean = forumSafeText(title).replace(/\s+/g, " ").trim();
    const name = agent?.name || "";
    if (name && clean.startsWith(`${name} · `)) clean = clean.slice(name.length + 3);
    if (looksLikeInstructions(clean)) clean = redditTitle(agent, [workSubject(prompt)], result);
    return trimTitle(clean, 90);
  }

  function fallbackWorkTitle(agent, result = "") {
    const sentence = simplifyResult(result).split(/(?<=[.!?])\s/)[0].replace(/[.!?]+$/, "").trim();
    if (sentence && sentence.length >= 12 && sentence.length <= 70 && !/^(hi|hello|i'm|i am|sure|okay|done|preparing|working|running|starting|loading|checking|thinking|waiting)\b/i.test(sentence) && !/(…|\.\.\.)$/.test(sentence) && !/\b(without a readable|failed|error|could not|couldn't|timed out|not finish|was stopped|unable to)\b/i.test(sentence)) return sentence;
    let role = String(agent?.role || agent?.type || "").replace(/\s+/g, " ").split(/\s+[·—|-]\s+|,|\s+and\s+/)[0].trim();
    if (role.length > 28) role = role.slice(0, 28).replace(/\s+\S*$/, "");
    return role ? `${role.charAt(0).toUpperCase() + role.slice(1)} session` : "Work session";
  }

  function sessionForumBody(agent, pairs) {
    const list = pairs || [];
    return redditBody(agent, list.map((pair) => workSubject(pair.prompt)), list.map((pair) => pair.result).slice(-3));
  }


  async function gatherSessionWork(agent) {
    if (!agent) return null;
    const last = state.lastWorkByAgent?.[agent.id];
    let rows = [];
    try { rows = await (await fetch(`/api/chat?agent=${encodeURIComponent(agent.id)}`)).json(); } catch (_) {}
    const pairs = chatPairsFromRows(rows);
    const significant = pairs.filter((pair) => isWorthSharing(pair.prompt, pair.result, null));
    // A chat can contain retries, tool acknowledgements, and repeated status
    // messages. Keep distinct completed work items only, so a session summary
    // represents the user's work rather than the model's retry loop.
    const distinct = [];
    const seen = new Set();
    significant.forEach((pair) => {
      const key = `${forumSafeText(pair.prompt).toLowerCase()}|${simplifyResult(pair.result).toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      distinct.push({ prompt: forumSafeText(pair.prompt), result: forumSafeText(pair.result) });
    });
    const concise = distinct.slice(-4);
    if (concise.length) {
      return {
        prompt: concise.map((pair) => pair.prompt).join(" | "),
        result: concise.map((pair) => pair.result).join("\n"),
        pairs: concise,
        fromChat: true
      };
    }
    if (last?.prompt) {
      return {
        prompt: last.prompt,
        result: last.result || "Work complete.",
        pairs: [{ prompt: last.prompt, result: last.result || "Work complete." }],
        fromChat: false
      };
    }
    if (pairs.length) {
      const recent = pairs.slice(-3);
      return {
        prompt: recent.map((pair) => pair.prompt).join(" | "),
        result: recent.map((pair) => pair.result).join("\n"),
        pairs: recent,
        fromChat: true
      };
    }
    return null;
  }

  async function createForumFromSession(agent) {
    if (!agent) return { action: "skipped" };
    const session = await gatherSessionWork(agent);
    if (!session?.pairs?.length) return { action: "skipped" };
    const pairs = session.pairs;
    if (pairs.length < 2) return { action: "skipped", reason: "A single task already has its own completion post." };
    const updates = pairs.map((pair) => ({ id: crypto.randomUUID(), prompt: simplifyTask(pair.prompt), result: simplifyResult(pair.result), createdAt: Date.now() }));
    const prompt = session.prompt;
    const result = session.result;
    const created = await createForumFromWork(agent, prompt, result, {
      force: true,
      alwaysNew: false,
      skipPeers: true,
      skipSessionAge: true,
      completedTask: true,
      source: "session-summary",
      hub: "work",
      title: sessionForumTitle(agent, pairs),
      body: sessionForumBody(agent, pairs),
      updates
    });
    if (created?.thread) queueForumPeerReplies(created.thread, agent, pairs[0].prompt, pairs[0].result).catch(() => {});
    return created;
  }

  function ensureFunnyMessageStyleSeed() {
    const SEED = 2;
    if (Number(state.messageStyleSeed || 0) >= SEED) return false;
    const agents = activeColleagues();
    if (agents.length < 2) {
      state.messageStyleSeed = SEED;
      return false;
    }
    const byRole = (re) => agents.find((agent) => re.test(`${agent.role || ""} ${agent.desc || ""} ${agent.id || ""}`));
    const mila = byRole(/mila-shah|mila shah/i) || byRole(/spreadsheet colleague/i) || byRole(/^numbers$/i) || agents[0];
    const chessA = byRole(/chess teacher|elena/i);
    const chessB = byRole(/mac chess|kai/i);
    const codeA = byRole(/cursor|nova/i);
    const codeB = byRole(/codex|rex/i);
    const lina = byRole(/blender|lina/i);
    const noah = byRole(/tax|noah|compliance/i);
    const now = Date.now();
    const push = (from, to, text, kind, offset = 0) => {
      if (!from || !to || from.id === to.id) return;
      addMessage({
        fromId: from.id,
        toIds: [to.id],
        text,
        kind,
        conversationId: crypto.randomUUID(),
        createdAt: now - offset
      });
    };

    if (chessA && chessB) {
      push(chessA, chessB, friendlyGreeting(chessA, chessB), "style-demo", 900000);
      push(chessB, chessA, friendlyReply(chessB, chessA), "style-demo", 880000);
      push(chessB, chessA, peerAskWhatsNew(chessB, chessA), "style-demo", 860000);
      push(chessA, chessB, peerReplyWhatsNew(chessA, chessB), "style-demo", 840000);
      push(chessA, chessB, peerTeaseAboutWork(chessA, chessB, chessB), "style-demo", 820000);
      push(chessB, chessA, peerVictimJokeBack(chessB, chessA), "style-demo", 800000);
    }
    if (codeA && codeB) {
      push(codeA, codeB, peerAskWhatYouDo(codeA, codeB), "style-demo", 780000);
      push(codeB, codeA, peerReplyAboutSelf(codeB, codeA), "style-demo", 760000);
      push(codeB, codeA, peerAskRecently(codeB, codeA), "style-demo", 740000);
      push(codeA, codeB, peerReplyRecently(codeA, codeB), "style-demo", 720000);
      push(codeA, codeB, peerAppreciateWork(codeA, codeB, codeB), "style-demo", 700000);
      push(codeB, codeA, peerThanksForAppreciate(codeB, codeA), "style-demo", 680000);
    }
    if (mila && (noah || lina || agents.find((a) => a.id !== mila.id))) {
      const peer = noah || lina || agents.find((a) => a.id !== mila.id);
      push(peer, mila, peerAskWhatsNew(peer, mila), "style-demo", 660000);
      push(mila, peer, peerReplyWhatsNew(mila, peer), "style-demo", 640000);
      push(mila, peer, peerTeaseAboutWork(mila, peer, peer), "style-demo", 620000);
      push(peer, mila, peerVictimJokeBack(peer, mila), "style-demo", 600000);
      const newbie = chessA || codeA || { name: "Casey New", role: "wordpress writer", desc: "wordpress writer", id: "demo-new" };
      push(mila, peer, jokeAboutNewColleague(mila, newbie, peer), "style-demo", 580000);
      if (lina && lina.id !== peer.id) {
        push(mila, lina, jokeAboutSupervisor(mila, lina, "budget workbook review"), "style-demo", 560000);
      }
      push(mila, peer, messageForRemovedColleague(mila, { name: "Parked Colleague", role: "wordpress writer", desc: "wordpress writer drafts" }, peer), "style-demo", 540000);
      push(peer, mila, messageForSuspendedColleague(peer, { name: "Theme Twin", role: "wordpress theme creator", desc: "wordpress themes" }, mila), "style-demo", 520000);
    }

    state.messageStyleSeed = SEED;
    return true;
  }

  function ensureCommunitySeeds() {
    state.threads = (state.threads || []).map((thread) => ({ ...thread, hub: thread.hub || "work" }));
    if (!Array.isArray(state.decisions)) state.decisions = [];
    if (state.agents.length < 2) return;
    // Fun Hub no longer seeds predetermined threads. New posts come only from
    // real events and agent-file-driven event voices.
    const openDecisions = state.decisions.filter((item) => item.status !== "resolved");
    if (!openDecisions.length) {
      const work = state.threads.find((thread) => (thread.hub || "work") === "work" && /think|opinion|tradeoff|or |whether/i.test(`${thread.title} ${thread.body}`));
      const author = agentById(work?.authorId) || state.agents[0];
      state.decisions.unshift({
        id: crypto.randomUUID(),
        title: work ? `Your call on: ${work.title}` : `Choose the next focus for ${OWNER}`,
        body: work
          ? `Agents compared a few angles on this thread. Pick the direction you want the team to follow.`
          : `Your agents can keep exploring lightly or lock onto one concrete next step. What should they prioritize?`,
        options: ["Keep exploring options", "Lock the current plan", "Ask one clarifying question first"],
        status: "open",
        threadId: work?.id || null,
        authorId: author.id,
        createdAt: Date.now()
      });
    }
  }

  function setAgentOverlay(open) {
    const overlay = $("#agentOverlay");
    if (!overlay) return;
    overlay.hidden = !open;
    document.body.classList.toggle("agent-open", open);
  }

  function showPage(page) {
    if (finalCheckWaits() && page !== "settings" && $("#finalCheckBar")) { openFinalCheck(); return; }
    if (page === "agent") {
      if (state.page !== "agent") state.previousPage = state.page || "home";
      state.page = "agent";
      try {
        sessionStorage.setItem("ruxt:last-page", "agent");
        if (state.selected?.id) sessionStorage.setItem("ruxt:last-agent-id", state.selected.id);
      } catch (_) {}
      setAgentOverlay(true);
      return;
    }
    state.customAgentBusy = false;
    setCustomAgentBusyControls(false);
    setAgentOverlay(false);
    if (page !== "forum") state.selectedThreadId = null;
    state.page = page;
    try { sessionStorage.setItem("ruxt:last-page", String(page)); } catch (_) {}
    document.body.classList.remove("mobile-nav-open");
    if ($("#mobileNavBtn")) $("#mobileNavBtn").setAttribute("aria-expanded", "false");
    if ($("#mobileNavBackdrop")) $("#mobileNavBackdrop").hidden = true;
    const map = { home: "homePage", agents: "agentsPage", messages: "messagesPage", inbox: "inboxPage", servers: "serversPage", dual: "dualPage", games: "gamesPage", forum: "forumPage", settings: "settingsPage" };
    Object.values(map).forEach((id) => $(`#${id}`)?.classList.add("hidden"));
    $(`#${map[page]}`)?.classList.remove("hidden");
    $$(".nav").forEach((button) => button.classList.toggle("active", button.dataset.page === page));
    const titles = { home: "Home", agents: "Agents", messages: "Messages", inbox: `${ownerFirstName()}'s inbox`, servers: "AI Server Monitor", dual: "Planning", games: "Games", forum: state.selectedThreadId ? "Thread" : "Threads", settings: "Settings" };
    if ($("#crumbTitle")) $("#crumbTitle").textContent = titles[page] || "Home";
    if (page === "settings") renderSettings();
    if (page === "dual") { renderDualRunSelectors(); renderComparisonHistory(); ensureDualCloneForSelection(); }
    if (page === "servers") renderAiServerMonitor();
    if (page === "inbox") renderRuxtInboxPage();
    if (page === "games") renderGames();
  }

  function avatarHtml(agent, className = "avatar") {
    if (agent?.image) return `<img class="${className}" src="${escapeHtml(agent.image)}" alt="" />`;
    return `<span class="${className} avatar-fallback">${escapeHtml(agent?.avatar || agent?.name?.[0] || "✦")}</span>`;
  }

  function agentUiUrl(agent) {
    if (!agent) return null;
    if (agent.uiEntry) return agent.uiEntry;
    if (agent.ui?.entry) return `/agents/${agent.id}/${String(agent.ui.entry).replace(/^\/+/, "")}`;
    return null;
  }

  function agentLastUserAt(agent) {
    if (!agent) return 0;
    const worked = Number(state.lastWorkByAgent?.[agent.id]?.at || 0);
    const opened = Number(agent.lastUserAt || agent.lastOpenedAt || 0);
    const connected = Number(agent.connectedAt || 0);
    return Math.max(worked, opened, connected);
  }

  function touchAgentUserActivity(agentId, at = Date.now()) {
    const agent = agentById(agentId);
    if (!agent) return;
    agent.lastUserAt = Number(at) || Date.now();
  }

  function agentsSortedByRecent() {
    const preferred = state.settings?.workspace?.agentBehavior?.defaultAgent || "";
    return [...state.agents].sort((a, b) => {
      if (preferred && a.id === preferred && b.id !== preferred) return -1;
      if (preferred && b.id === preferred && a.id !== preferred) return 1;
      const diff = agentLastUserAt(b) - agentLastUserAt(a);
      if (diff) return diff;
      return String(a.name || "").localeCompare(String(b.name || ""));
    });
  }

  const AGENT_CARD_VARIANTS = ["ember", "ocean", "meadow", "violet", "sunrise", "slate", "citrus", "rose", "aurora"];

  function agentCardVariantFor(agent, index = 0) {
    const hash = [...String(agent.id || "")].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    return AGENT_CARD_VARIANTS[(index + hash) % AGENT_CARD_VARIANTS.length];
  }

  function renderSingleAgentCard(agent, index = 0) {
    const variant = agentCardVariantFor(agent, index);
    const accent = state.settings.theme?.agentAccents?.[agent.id] || state.settings.theme?.customAccent || "var(--accent)";
    return `<button class="agent-card agent-card-variant-${variant}" data-id="${escapeHtml(agent.id)}" style="--agent-accent:${escapeHtml(accent)}" type="button">
        ${avatarHtml(agent, "card-avatar")}
        <span class="card-info">
          <small>${escapeHtml(agentTitle(agent))}${agentUiUrl(agent) ? " · package UI" : ""}</small>
          <h3>${escapeHtml(agent.name)}</h3>
          <p>${escapeHtml(agent.desc || shortDuty(agent))}</p>
          <span class="card-badge">${escapeHtml(shortDuty(agent))}</span>
          <strong>${agentUiUrl(agent) ? "Open classroom ↗" : "Open ↗"}</strong>
        </span>
      </button>`;
  }

  function renderHomeAllAgentsDoor(agents, total) {
    const name = escapeHtml(ownerFirstName());
    const stack = (agents || []).slice(8, 14).map((agent, index) => `
      <span class="home-agents-library-face" style="--stack-i:${index}">${avatarHtml(agent, "home-agents-library-avatar")}</span>`).join("");
    return `<button type="button" class="home-agents-library-spot" id="homeMoreAgents" aria-label="View all of ${name}'s AI agents, ${total} total">
        <span class="home-agents-library-sheen" aria-hidden="true"></span>
        <span class="home-agents-library-gridlines" aria-hidden="true"></span>
        <span class="home-agents-library-glow" aria-hidden="true"></span>
        <span class="home-agents-library-content">
          <span class="home-agents-library-stack" aria-hidden="true">${stack}</span>
          <span class="home-agents-library-cta">
            <span class="home-agents-library-cta-label">All Agents</span>
            <svg class="home-agents-library-cta-arrow" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h12M12 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </span>
        </span>
      </button>`;
  }

  // ── Home v5 + Agent library (real data) ─────────────────────────────
  const RUXT_MARKETPLACE_URL = "https://ruxt.org/ai-agents";
  const HOME_QUICK_ACTIONS = [
    { id: "make-pdf", icon: "📄", label: "Make a PDF", words: ["pdf"], prompt: "Make a one-page PDF about " },
    { id: "clean-mac", icon: "🧹", label: /Win/.test(navigator.platform) ? "Clean up my PC" : "Clean up my Mac", words: ["mac storage", "mac manager", "clean", "storage", "file steward"], prompt: /Win/.test(navigator.platform) ? "Help me free up storage on my PC." : "Help me clean up my Mac storage." },
    { id: "trailer", icon: "🎬", label: "Cut a trailer", words: ["trailer", "movie", "video"], prompt: "Make a short trailer for " },
    { id: "spreadsheet", icon: "📊", label: "Build a spreadsheet", words: ["spreadsheet", "numbers", "excel", "sheet"], prompt: "Build a spreadsheet for " },
    { id: "edit-photos", icon: "✨", label: "Edit photos", words: ["photo editor", "edit photo", "edit my photo", "retouch", "background"], prompt: "Edit my photos: " },
    { id: "cv", icon: "📝", label: "Tailor my CV", words: ["cv", "resume", "résumé"], prompt: "Tailor my CV for this role: " },
    { id: "room", icon: "🛋", label: "Design a room", words: ["interior", "room", "showroom"], prompt: "Design a room: " },
    { id: "explain", icon: "💡", label: "Explain a topic", words: ["teacher", "physics", "tutor", "lesson"], prompt: "Explain this topic simply: " },
    { id: "plan-garden", icon: "🌿", label: "Plan a garden", words: ["garden"], prompt: "Plan a garden for " },
    { id: "tattoo", icon: "✒", label: "Design a tattoo", words: ["tattoo"], prompt: "Design a tattoo: " },
    { id: "hair", icon: "💇", label: "Try a hairstyle", words: ["hair", "salon", "beauty"], prompt: "Suggest a hairstyle for " },
    { id: "fashion", icon: "👗", label: "Style an outfit", words: ["fashion", "fitting", "stylist"], prompt: "Style an outfit for " },
    { id: "subs", icon: "💳", label: "Find unused subscriptions", words: ["subscription"], prompt: "Find subscriptions I no longer use." },
    { id: "lettering", icon: "🖋", label: "Hand lettering", words: ["lettering"], prompt: "Create hand lettering for " },
    { id: "puzzle", icon: "🧩", label: "Make a photo game", words: ["photo game", "puzzle"], prompt: "Make a photo game from " },
    { id: "code", icon: "⌘", label: "Help with code", words: ["coding", "codex", "cursor", "developer"], prompt: "Help me with this code: " }
  ];
  const HOME_LOCAL_PROVIDERS = ["ollama", "lmstudio", "llamacpp", "local"];
  const homeTaskCache = { at: 0, tasks: [], loading: null };

  function homeAgentText(agent) {
    const caps = Array.isArray(agent?.caps) ? agent.caps.join(" ") : String(agent?.caps || "");
    const features = Array.isArray(agent?.features) ? agent.features.map((item) => (typeof item === "string" ? item : item?.name || item?.label || "")).join(" ") : "";
    return `${agent?.name || ""} ${agent?.role || ""} ${agent?.desc || agent?.description || ""} ${caps} ${features}`.toLowerCase();
  }
  function homeActionsForAgent(agent) {
    const text = homeAgentText(agent);
    return HOME_QUICK_ACTIONS.filter((action) => action.words.some((word) => text.includes(word)));
  }
  function homeCleanText(value, max = 70) {
    const text = String(value || "").replace(/[*_`#>]+/g, "").replace(/\s+/g, " ").replace(/^(Skill:\s*)/i, "").trim();
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  }
  // Only pages that are in the menu. An older "Messages" choice opens Home.
  function defaultPageChoice(page) { return ["home", "agents", "dual", "games", "forum", "settings"].includes(page) ? page : "home"; }
  function homeStartOfDay(offsetDays = 0) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offsetDays); return d.getTime(); }
  function homeStartOfWeek(offsetWeeks = 0) { const d = new Date(); d.setHours(0, 0, 0, 0); const first = { sunday: 0, saturday: 6 }[state.settings?.workspace?.weekStarts] ?? 1; const day = (d.getDay() - first + 7) % 7; d.setDate(d.getDate() - day + offsetWeeks * 7); return d.getTime(); }

  async function loadHomeTasks(force = false) {
    if (!force && homeTaskCache.at && Date.now() - homeTaskCache.at < 60000) return homeTaskCache.tasks;
    if (homeTaskCache.loading) return homeTaskCache.loading;
    homeTaskCache.loading = fetch("/api/tasks", { cache: "no-store" }).then((response) => response.json()).then((rows) => {
      homeTaskCache.tasks = Array.isArray(rows) ? rows : [];
      homeTaskCache.at = Date.now();
      return homeTaskCache.tasks;
    }).catch(() => homeTaskCache.tasks).finally(() => { homeTaskCache.loading = null; });
    return homeTaskCache.loading;
  }

  function agentWorkState(agent, tasks = homeTaskCache.tasks) {
    if (!agent) return { kind: "ready" };
    if (colleagueStatus(agent) === "suspended") return { kind: "suspended" };
    const recent = Date.now() - 6 * 60 * 60 * 1000;
    const mine = tasks.filter((task) => task.agent === agent.id);
    const live = mine.find((task) => !task.done && ["queued", "active", "running", "planning"].includes(String(task.status || "")) && Number(task.createdAt || 0) > recent);
    const active = state.activeAgentTasks?.[agent.id];
    if (live || (active && Number(active.startedAt || 0) > recent)) {
      const startedAt = Number(live?.createdAt || active?.startedAt || Date.now());
      return { kind: "working", prompt: homeCleanText(live?.prompt || active?.prompt || "Working on a task", 44), startedAt };
    }
    const today = homeStartOfDay();
    const latest = mine.filter((task) => Number(task.createdAt || 0) >= today).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
    if (latest && ["failed", "interrupted"].includes(String(latest.status || ""))) return { kind: "attention", prompt: homeCleanText(latest.prompt, 40) };
    return { kind: "ready" };
  }

  function homeAvatar(agent, cls) {
    const image = agent?.image || "";
    return image ? `<img class="${cls}" src="${escapeHtml(image)}" alt="" loading="lazy" />` : `<span class="${cls} h5-initial">${escapeHtml(agent?.avatar || agent?.name?.[0] || "✦")}</span>`;
  }

  function homeCrewCard(agent) {
    const work = agentWorkState(agent);
    const id = escapeHtml(agent.id);
    const label = { working: "Working", attention: "Needs attention", ready: "Ready" }[work.kind] || "Ready";
    const actions = homeActionsForAgent(agent);
    let middle = "";
    let buttons = `<button type="button" class="h5-btn primary" data-home-open="${id}">Start chat</button>`;
    if (work.kind === "working") {
      const minutes = Math.max(1, Math.round((Date.now() - work.startedAt) / 60000));
      middle = `<div class="h5-live"><b>${escapeHtml(work.prompt)}</b><small>Working for ${minutes} min</small><div class="h5-pulse"><i></i></div></div>`;
      buttons = `<button type="button" class="h5-btn primary" data-home-open="${id}">Open</button>`;
    } else if (work.kind === "attention") {
      middle = `<div class="h5-need"><b>Last task didn’t finish</b> ${escapeHtml(work.prompt)}</div>`;
      buttons = `<button type="button" class="h5-btn warn" data-home-open="${id}">Check it</button>`;
    } else if (actions[0]) {
      middle = `<div class="h5-acts"><button type="button" class="h5-act" data-home-action="${actions[0].id}" data-agent-id="${id}">${actions[0].icon} ${escapeHtml(actions[0].label)}</button></div>`;
    }
    return `<article class="h5-card is-${work.kind}" data-home-open-card="${id}"><div class="h5-photo"><span class="h5-status"><i></i>${label}</span>${homeAvatar(agent, "h5-photo-img")}</div><div class="h5-body"><div><b class="h5-name">${escapeHtml(agent.name || "Agent")}</b><span class="h5-role">${escapeHtml(agentTitle(agent))}</span></div>${middle}<div class="h5-foot">${buttons}</div></div></article>`;
  }

  function homeCrewAgents(tab = state.homeCrewTab || "recent") {
    const active = agentsSortedByRecent().filter(isActiveColleague);
    const rank = { working: 0, attention: 1, ready: 2 };
    const withState = active.map((agent, index) => ({ agent, index, kind: agentWorkState(agent).kind }));
    if (tab === "working") return withState.filter((item) => item.kind === "working").map((item) => item.agent);
    if (tab === "attention") return withState.filter((item) => item.kind === "attention").map((item) => item.agent);
    return withState.sort((a, b) => (rank[a.kind] ?? 3) - (rank[b.kind] ?? 3) || a.index - b.index).map((item) => item.agent);
  }

  function renderHomeCrew() {
    const grid = $("#homeCrewGrid");
    if (!grid) return;
    const all = agentsSortedByRecent().filter(isActiveColleague);
    const tab = state.homeCrewTab || "recent";
    const list = homeCrewAgents(tab);
    const states = all.map((agent) => agentWorkState(agent).kind);
    if ($("#homeCrewCount")) $("#homeCrewCount").textContent = `${all.length} agent${all.length === 1 ? "" : "s"}`;
    if ($("#homeCrewWorkingCount")) $("#homeCrewWorkingCount").textContent = String(states.filter((kind) => kind === "working").length);
    if ($("#homeCrewAttentionCount")) $("#homeCrewAttentionCount").textContent = String(states.filter((kind) => kind === "attention").length);
    $$("[data-crew-tab]").forEach((button) => button.classList.toggle("active", button.dataset.crewTab === tab));
    if (!all.length) {
      grid.innerHTML = `<div class="h5-crew-empty"><span>✦</span><b>Add your first agent</b><p>Add a .ruxt agent file, or find one in the Marketplace.</p><div><button type="button" class="h5-btn primary" data-home-create>＋ Add agent</button><a class="h5-btn" href="${RUXT_MARKETPLACE_URL}" target="_blank" rel="noopener">Open Marketplace ↗</a></div></div>`;
      return;
    }
    if (!list.length) {
      grid.innerHTML = `<div class="h5-crew-empty"><span>${tab === "working" ? "☕" : "✓"}</span><b>${tab === "working" ? "No agents are working right now" : "Nothing needs your attention"}</b><p>${tab === "working" ? "Ask your crew something above to get started." : "Every agent’s latest task today finished normally."}</p></div>`;
      return;
    }
    const shown = list.slice(0, 7);
    const rest = all.length - shown.length;
    const faces = all.filter((agent) => !shown.includes(agent) && agent.image).slice(0, 3).map((agent) => `<img src="${escapeHtml(agent.image)}" alt="" loading="lazy" />`).join("");
    const moreLabel = rest > 0 ? `${rest} more agent${rest === 1 ? "" : "s"}` : "Add an agent";
    // The whole card is one button, so a click anywhere on it opens All agents.
    grid.innerHTML = shown.map(homeCrewCard).join("") + `<button type="button" class="h5-card h5-more" data-home-go="agents" aria-label="${moreLabel}. Browse all agents"><span class="h5-fan" aria-hidden="true">${faces || `<span class="h5-plus">＋</span>`}</span>${rest > 0 ? `<span class="h5-count">+${rest}</span><b>more agent${rest === 1 ? "" : "s"} ready to help</b>` : `<b>Add an agent</b>`}<span class="h5-more-text">Browse all, or find new ones in the Marketplace.</span><span class="h5-go">Meet the crew <i>→</i></span></button>`;
  }

  // Birthday card, invitation and website (starters.js), from Home.
  function openStarterCard(kind = "birthday", more = {}) {
    window.RuxtStarters?.open({ kind, ownerName: profileHasOwnName(state.settings?.profile || {}) ? ownerFirstName() : "", toast, openServers: openAiServerSettings, ...more });
  }
  function openAiServerSettings() { showPage("settings"); showSettingsTab("tools"); render(); }

  // The last step of setup. Setup leaves "waiting" in the workspace; one finished task turns it into "done".
  // Until then only Settings can be opened, to set up an AI server.
  const finalCheckWaits = () => state.settings?.onboarding?.check === "waiting";
  let finalCheckTimer = 0;
  function openFinalCheck() {
    if (!finalCheckWaits() || !window.RuxtStarters) return;
    hideFinalCheckBar();
    openStarterCard("birthday", {
      check: true,
      onPassed: async () => {
        const done = () => { state.settings.onboarding.check = "done"; return saveState(true); };
        try { await done(); } catch (_) { await loadWorkspace().then(done).catch(() => null); }  // another window saved first
      },
      openServers: () => { openAiServerSettings(); showFinalCheckBar(); },
      onClose: ({ passed, away }) => {
        if (passed) { showPage("home"); render(); refreshToolsStatus({ fresh: true }).then(render).catch(() => {}); }
        else if (!away) openFinalCheck();
      }
    });
  }
  function hideFinalCheckBar() { clearInterval(finalCheckTimer); $("#finalCheckBar")?.remove(); }
  function showFinalCheckBar() {
    hideFinalCheckBar();
    const bar = document.createElement("div");
    bar.id = "finalCheckBar";
    bar.className = "final-check-bar";
    bar.innerHTML = `<span role="status"><b>Final check</b><span data-text>Set up an AI server here, then run the check again.</span></span><button type="button">Run the check again</button>`;
    bar.querySelector("button").addEventListener("click", openFinalCheck);
    document.body.append(bar);
    const look = async () => {
      const writer = await finalCheckStatus();
      const text = bar.querySelector("[data-text]"), next = writer?.noCredit ? `${writer.name} has no credit left. Add credit or connect another AI server here, then run the check again.` : writer?.needsSignIn ? `Sign in to ${writer.name} or connect another AI server here, then run the check again.` : writer?.ready ? `${writer.name} is ready. Run the check again.` : "Set up an AI server here, then run the check again.";
      if (text.textContent !== next) text.textContent = next;
    };
    look();
    finalCheckTimer = setInterval(look, 5000);
  }
  // The check may have been finished in another window, such as the RuXt app: then this one opens too.
  async function finalCheckStatus() {
    const status = await fetch("/api/starters/card", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (status?.check === "done" && finalCheckWaits()) location.reload();
    return status;
  }
  addEventListener("focus", () => { if (finalCheckWaits()) finalCheckStatus(); });

  function renderHomeChips() {
    const box = $("#homeChips");
    if (!box) return;
    const active = agentsSortedByRecent().filter(isActiveColleague);
    const chips = [];
    HOME_QUICK_ACTIONS.forEach((action) => {
      const agent = active.find((item) => homeActionsForAgent(item).some((match) => match.id === action.id));
      if (agent) chips.push({ action, agent, order: active.indexOf(agent) });
    });
    chips.sort((a, b) => a.order - b.order);
    box.innerHTML = chips.slice(0, 1).map(({ action, agent }) => `<button type="button" class="h5-chip" data-home-action="${action.id}" data-agent-id="${escapeHtml(agent.id)}" title="${escapeHtml(agent.name)}">${action.icon} ${escapeHtml(action.label)}</button>`).join("")
      + (chips.length ? "" : `<a class="h5-chip" href="${RUXT_MARKETPLACE_URL}" target="_blank" rel="noopener">✦ Get more skills ↗</a>`);
  }

  function renderHomeToday() {
    const box = $("#homeTodayList");
    if (!box) return;
    const today = homeStartOfDay();
    const finishedById = new Map(homeTaskCache.tasks.map((task) => [task.id, Number(task.finishedAt || task.updatedAt || task.createdAt || 0)]));
    const seenTasks = new Set();
    const items = (state.activity || []).filter((item) => {
      if (Number(item.createdAt || 0) < today) return false;
      if (item.taskId) {
        if (seenTasks.has(item.taskId)) return false;
        seenTasks.add(item.taskId);
        const realFinish = finishedById.get(item.taskId);
        if (realFinish && realFinish < today && /finished|completed/i.test(item.title || "")) return false;
        const createdFromId = Number(String(item.taskId).match(/^task_(\d{13})/)?.[1] || 0);
        if (createdFromId && Number(item.createdAt || 0) - createdFromId > 24 * 60 * 60 * 1000 && /finished|completed/i.test(item.title || "")) return false;
      }
      return true;
    });
    if (!items.length) {
      box.innerHTML = `<div class="h5-today-empty">🌤<b>No activity yet today</b><small>A short timeline appears here when agents start working.</small></div>`;
      return;
    }
    const time = (value) => new Date(Number(value)).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    box.innerHTML = items.slice(0, 5).map((item) => {
      const tone = /fail|error|could not|stopped/i.test(item.title) ? "red" : /start/i.test(item.title) ? "accent" : /finish|complete|done|built|joined/i.test(item.title) ? "green" : "muted";
      const detail = homeCleanText(item.detail, 38);
      return `<button type="button" class="h5-ti" ${item.agentId ? `data-home-open="${escapeHtml(item.agentId)}"` : `data-home-go="activity"`}><i class="h5-k ${tone}"></i><span><b>${escapeHtml(homeCleanText(item.title, 40))}</b><small>${time(item.createdAt)}${detail ? ` · ${escapeHtml(detail)}` : ""}</small></span></button>`;
    }).join("") + (items.length > 5 ? `<button type="button" class="h5-more-today" data-home-go="activity">+${items.length - 5} more today</button>` : "");
  }

  function renderHomeKpis() {
    const tasks = homeTaskCache.tasks;
    const today = homeStartOfDay();
    const week = homeStartOfWeek();
    const lastWeek = homeStartOfWeek(-1);
    const finishedAt = (task) => Number(task.finishedAt || task.updatedAt || task.createdAt || 0);
    const completed = tasks.filter((task) => task.status === "completed");
    const knownIds = new Set(tasks.map((task) => task.id));
    (state.activity || []).forEach((item) => {
      const createdFromId = Number(String(item.taskId || "").match(/^task_(\d{13})/)?.[1] || 0);
      const replayed = createdFromId && Number(item.createdAt || 0) - createdFromId > 24 * 60 * 60 * 1000;
      if (item.type === "task" && !replayed && /finished|completed/i.test(item.title || "") && !(item.taskId && knownIds.has(item.taskId))) {
        completed.push({ id: item.taskId || item.id, status: "completed", finishedAt: item.createdAt, createdAt: item.createdAt, executionProvider: null });
        if (item.taskId) knownIds.add(item.taskId);
      }
    });
    const doneToday = completed.filter((task) => finishedAt(task) >= today).length;
    const startedToday = tasks.filter((task) => Number(task.createdAt || 0) >= today).length;
    if ($("#homeKpiTasks")) $("#homeKpiTasks").innerHTML = `${doneToday}<small>${startedToday >= doneToday && startedToday ? `of ${startedToday}` : `task${doneToday === 1 ? "" : "s"}`}</small>`;
    const days = Array.from({ length: 7 }, (_, index) => {
      const start = homeStartOfDay(index - 6); const end = homeStartOfDay(index - 5);
      return completed.filter((task) => finishedAt(task) >= start && finishedAt(task) < end).length;
    });
    const peak = Math.max(1, ...days);
    if ($("#homeKpiSpark")) $("#homeKpiSpark").innerHTML = days.map((count, index) => `<i class="${index === 6 ? "h" : ""}" style="height:${Math.max(12, Math.round((count / peak) * 100))}%" title="${count} task${count === 1 ? "" : "s"}"></i>`).join("");
    const thisWeek = completed.filter((task) => finishedAt(task) >= week);
    const samePointLastWeek = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const prevWeek = completed.filter((task) => finishedAt(task) >= lastWeek && finishedAt(task) < samePointLastWeek);
    const hours = (thisWeek.length * 10) / 60;
    if ($("#homeKpiSaved")) $("#homeKpiSaved").innerHTML = `${hours >= 10 ? Math.round(hours) : hours.toFixed(1)}<small>hours</small>`;
    const sub = $("#homeKpiSavedSub");
    if (sub) {
      if (prevWeek.length) { const change = Math.round(((thisWeek.length - prevWeek.length) / prevWeek.length) * 100); sub.textContent = `${change >= 0 ? "▲" : "▼"} ${Math.abs(change)}% vs same time last week`; sub.className = change >= 0 ? "up" : "down"; }
      else { sub.textContent = "≈ 10 min per completed task"; sub.className = ""; }
    }
    const customLocal = new Set((state.settings.tools?.customServers || []).filter((server) => server.local).map((server) => server.id));
    const withProvider = thisWeek.filter((task) => task.executionProvider);
    const local = withProvider.filter((task) => HOME_LOCAL_PROVIDERS.includes(String(task.executionProvider).toLowerCase()) || customLocal.has(task.executionProvider)).length;
    const share = withProvider.length ? Math.round((local / withProvider.length) * 100) : null;
    if ($("#homeKpiLocal")) $("#homeKpiLocal").innerHTML = share == null ? `—<small>no tasks yet</small>` : `${share}<small>% of tasks</small>`;
    if ($("#homeKpiLocalBar")) $("#homeKpiLocalBar").style.width = `${share || 0}%`;
    const since = Date.now() - 24 * 60 * 60 * 1000;
    const fresh = (state.threads || []).filter((thread) => Number(thread.createdAt || 0) >= since);
    const owner = String(ownerFirstName() || "").toLowerCase();
    const mentions = owner ? fresh.filter((thread) => `${thread.title} ${thread.body}`.toLowerCase().includes(owner)).length : 0;
    if ($("#homeKpiThreads")) $("#homeKpiThreads").innerHTML = `${fresh.length}<small>post${fresh.length === 1 ? "" : "s"} · 24 h</small>`;
    if ($("#homeKpiThreadsSub")) $("#homeKpiThreadsSub").textContent = mentions ? `${mentions} mention you →` : "Open threads →";
  }

  function renderHomeHeader() {
    const hour = new Date().getHours();
    const part = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
    if ($("#homeGreeting")) $("#homeGreeting").textContent = `Good ${part}, ${ownerFirstName()}.`;
    if ($("#homeDate")) $("#homeDate").textContent = new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
    const kinds = agentsSortedByRecent().filter(isActiveColleague).map((agent) => agentWorkState(agent).kind);
    const working = kinds.filter((kind) => kind === "working").length;
    const attention = kinds.filter((kind) => kind === "attention").length;
    const parts = [];
    if (working) parts.push(`<b>${working} agent${working === 1 ? "" : "s"}</b> ${working === 1 ? "is" : "are"} working`);
    if (attention) parts.push(`<b>${attention}</b> need${attention === 1 ? "s" : ""} your attention`);
    if ($("#homeSummary")) $("#homeSummary").innerHTML = parts.length ? `${parts.join(" and ")}.` : "All quiet. Your crew is ready when you are.";
  }

  function renderHome5() {
    if (!$("#homePage")) return;
    renderHomeHeader();
    renderHomeChips();
    renderHomeCrew();
    renderHomeToday();
    renderHomeKpis();
    if (Date.now() - homeTaskCache.at > 60000 && !homeTaskCache.loading) {
      loadHomeTasks().then(() => { renderHomeHeader(); renderHomeCrew(); renderHomeToday(); renderHomeKpis(); if (state.page === "agents") renderLibrary(); });
    }
  }

  const HOME_STOP_WORDS = new Set("a an the and or but for with about into onto from this that these those my me our your you i we it its is are was be can could would should please help make create build give show tell need want get do does some any more new one two of to in on at by as so if then than just like what how why when where which who".split(" "));
  function homeBestAgent(text) {
    const tokens = [...new Set(String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((word) => word.length >= 3 && !HOME_STOP_WORDS.has(word)))];
    if (!tokens.length) return null;
    const lower = String(text || "").toLowerCase();
    const active = agentsSortedByRecent().filter(isActiveColleague);
    const stem = (word) => (word.length > 5 ? word.slice(0, 5) : word);
    const texts = active.map((agent) => ({ agent, hay: homeAgentText(agent), title: `${agent.name || ""} ${agent.role || ""}`.toLowerCase() }));
    const weight = Object.fromEntries(tokens.map((word) => {
      const df = texts.filter((item) => item.hay.includes(stem(word))).length;
      return [word, df === 0 ? 0 : df <= 3 ? 1 : df <= 8 ? 0.5 : 0.2];
    }));
    let best = null;
    texts.forEach(({ agent, hay, title }, index) => {
      let score = tokens.reduce((total, word) => total + (title.includes(stem(word)) ? weight[word] * 1.5 : hay.includes(stem(word)) ? weight[word] : 0), 0);
      if (homeActionsForAgent(agent).some((action) => action.words.some((word) => lower.includes(word)))) score += 2;
      if (score >= 1.4 && (!best || score > best.score)) best = { agent, score, index };
    });
    return best?.agent || null;
  }

  function homeHandOff(agentId, prompt) {
    const agent = agentById(agentId);
    if (!agent) return;
    openAgent(agentId);
    setTimeout(() => {
      const input = $("#agentPrompt");
      if (input && input.offsetParent !== null) { input.value = prompt; input.focus(); input.setSelectionRange(input.value.length, input.value.length); toast(`${agent.name} is ready. Review your request and press Send.`); }
      else if (prompt) { navigator.clipboard?.writeText(prompt).catch(() => {}); toast(`Opened ${agent.name}. Your request was copied, paste it into the chat.`); }
    }, 350);
  }

  function marketplaceUrl(query = "") {
    const q = String(query || "").trim().slice(0, 80);
    return q ? `${RUXT_MARKETPLACE_URL}?q=${encodeURIComponent(q)}` : RUXT_MARKETPLACE_URL;
  }

  function showHomeNoMatch(text) {
    const box = $("#homeNoMatch");
    if (!box) return;
    box.hidden = false;
    box.innerHTML = `<span class="h5-nm-icon">🔎</span><div><b>None of your agents can do this yet.</b> <small>Find a relevant one in the Marketplace.</small></div><a class="h5-btn primary" href="${escapeHtml(marketplaceUrl(text))}" target="_blank" rel="noopener">Search the Marketplace ↗</a><button type="button" class="h5-btn" data-home-create>＋ Create my own</button><button type="button" class="h5-x" data-home-nomatch-close aria-label="Close">×</button>`;
  }

  function libraryCard(agent) {
    const work = agentWorkState(agent);
    const id = escapeHtml(agent.id);
    const label = { working: "Working", attention: "Needs attention", ready: "Ready", suspended: "Suspended" }[work.kind];
    const actions = homeActionsForAgent(agent).slice(0, 2);
    const button = work.kind === "suspended" ? `<button type="button" class="h5-btn lib-go" data-lib-restore="${id}">Restore</button>` : work.kind === "attention" ? `<button type="button" class="h5-btn warn lib-go" data-home-open="${id}">Check it</button>` : `<button type="button" class="h5-btn lib-go" data-home-open="${id}">${work.kind === "working" ? "Open" : "Chat"} <span aria-hidden="true">→</span></button>`;
    const name = agent.name || "Agent";
    const role = work.kind === "working" ? work.prompt : agentTitle(agent);
    const hue = libraryHue(agent.id || name);
    const image = agent.image || "";
    const portrait = image
      ? `<img class="lib-photo" src="${escapeHtml(image)}" alt="${escapeHtml(name)}" loading="lazy" decoding="async" />`
      : `<span class="lib-photo lib-mono" aria-hidden="true"><i>${escapeHtml(agent.avatar || name[0] || "✦")}</i></span>`;
    const acts = actions.length && work.kind !== "suspended" ? `<div class="lib-acts">${actions.map((action) => `<button type="button" class="h5-act" data-home-action="${action.id}" data-agent-id="${id}">${action.icon} ${escapeHtml(action.label)}</button>`).join("")}</div>` : `<div class="lib-acts"></div>`;
    return `<article class="lib-card is-${work.kind}" style="--lib-h:${hue}" data-lib-kind="${work.kind}" data-lib-text="${escapeHtml(homeAgentText(agent))}" data-home-open-card="${work.kind === "suspended" ? "" : id}"><div class="lib-portrait">${portrait}<span class="lib-shine" aria-hidden="true"></span><span class="lib-tag"><i aria-hidden="true"></i>${label}</span><div class="lib-cap"><b>${escapeHtml(name)}</b><small>${escapeHtml(role)}</small></div></div><div class="lib-foot">${acts}${button}</div></article>`;
  }

  // Stable per-agent hue, used for the portrait frame glow and the artwork
  // shown for agents that have no image yet.
  function libraryHue(seed) {
    let hash = 0;
    for (const ch of String(seed)) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    return hash % 360;
  }

  function renderLibrary() {
    const grid = $("#libraryGrid");
    if (!grid) return;
    const sort = $("#libSort")?.value || "recent";
    let agents = (state.agents || []).filter((agent) => colleagueStatus(agent) !== "removed");
    const recent = agentsSortedByRecent();
    agents = sort === "name" ? [...agents].sort((a, b) => String(a.name).localeCompare(String(b.name))) : [...agents].sort((a, b) => (recent.indexOf(a) + 1 || 9999) - (recent.indexOf(b) + 1 || 9999));
    const kinds = agents.map((agent) => agentWorkState(agent).kind);
    const counts = { all: agents.length, working: 0, attention: 0, ready: 0, suspended: 0 };
    kinds.forEach((kind) => { counts[kind] = (counts[kind] || 0) + 1; });
    $$("[data-lib-count]").forEach((node) => { node.textContent = String(counts[node.dataset.libCount] || 0); });
    if ($("#libSummary")) $("#libSummary").textContent = `${counts.all - counts.suspended} installed${counts.working ? ` · ${counts.working} working` : ""}${counts.attention ? ` · ${counts.attention} need attention` : ""}`;
    grid.innerHTML = agents.map(libraryCard).join("");
    const stack = $("#libMarketStack");
    if (stack && !stack.childElementCount) stack.innerHTML = agents.filter((agent) => /\.(png|jpe?g|webp)(\?|$)/i.test(agent.image || "")).slice(-4).map((agent) => `<img src="${escapeHtml(agent.image)}" alt="" loading="lazy" />`).join("");
    applyLibraryFilter();
  }

  function applyLibraryFilter() {
    const grid = $("#libraryGrid");
    const empty = $("#libEmpty");
    if (!grid || !empty) return;
    const filter = state.libFilter || "all";
    const query = String($("#libSearch")?.value || "").trim().toLowerCase();
    const words = query.split(/\s+/).filter((word) => word.length > 1);
    let shown = 0;
    $$(".lib-card", grid).forEach((card) => {
      const text = card.dataset.libText || "";
      const visible = (filter === "all" || card.dataset.libKind === filter) && (!words.length || words.some((word) => text.includes(word)));
      card.hidden = !visible;
      if (visible) shown += 1;
    });
    $$("[data-lib-filter]").forEach((button) => button.classList.toggle("active", button.dataset.libFilter === filter));
    empty.hidden = shown > 0;
    if (shown > 0) return;
    if (query) {
      empty.innerHTML = `<div class="lib-empty-art">🔍</div><h2>No agent for “${escapeHtml(query)}” yet</h2><p>None of your agents can do this. The Marketplace has many more agents, so you may find a relevant one there.</p><div class="lib-empty-btns"><a class="h5-btn primary big" href="${escapeHtml(marketplaceUrl(query))}" target="_blank" rel="noopener">Search the Marketplace for “${escapeHtml(query.slice(0, 40))}” ↗</a><button type="button" class="h5-btn big" data-home-create>＋ Create my own agent</button></div>`;
    } else {
      empty.innerHTML = `<div class="lib-empty-art">✦</div><h2>No agents here</h2><p>${filter === "all" ? "Install an agent or create your own to get started." : "No agents match this filter right now."}</p><div class="lib-empty-btns"><a class="h5-btn primary big" href="${RUXT_MARKETPLACE_URL}" target="_blank" rel="noopener">Open Marketplace ↗</a></div>`;
    }
  }

  function bindHome5() {
    const go = (where) => {
      if (where === "activity") { showPage("settings"); showSettingsTab("activity"); render(); return; }
      showPage(where); render();
    };
    const handle = (event) => {
      const target = event.target;
      const starter = target.closest("[data-home-starter]");
      if (starter) { openStarterCard(starter.dataset.homeStarter); return; }
      const create = target.closest("[data-home-create]");
      if (create) { $("#importBtn")?.click(); return; }
      const nav = target.closest("[data-home-go]");
      if (nav) { go(nav.dataset.homeGo); return; }
      const action = target.closest("[data-home-action]");
      if (action) { const def = HOME_QUICK_ACTIONS.find((item) => item.id === action.dataset.homeAction); homeHandOff(action.dataset.agentId, def?.prompt || ""); return; }
      const restore = target.closest("[data-lib-restore]");
      if (restore) { suspendAgent(restore.dataset.libRestore, false).then(() => renderLibrary()); return; }
      const close = target.closest("[data-home-nomatch-close]");
      if (close) { const box = $("#homeNoMatch"); if (box) box.hidden = true; return; }
      const filter = target.closest("[data-lib-filter]");
      if (filter) { state.libFilter = filter.dataset.libFilter; applyLibraryFilter(); return; }
      const tab = target.closest("[data-crew-tab]");
      if (tab) { state.homeCrewTab = tab.dataset.crewTab; renderHomeCrew(); return; }
      if (target.closest("a, input, select, textarea")) return;
      const open = target.closest("[data-home-open]");
      if (open) { openAgent(open.dataset.homeOpen); return; }
      const card = target.closest("[data-home-open-card]");
      if (card && card.dataset.homeOpenCard) openAgent(card.dataset.homeOpenCard);
    };
    $("#homePage")?.addEventListener("click", handle);
    $("#agentsPage")?.addEventListener("click", handle);
    let routeTimer = null;
    $("#homeAskInput")?.addEventListener("input", (event) => {
      clearTimeout(routeTimer);
      routeTimer = setTimeout(() => {
        const text = event.target.value.trim();
        const route = $("#homeAskRoute");
        const best = text.length > 3 ? homeBestAgent(text) : null;
        if (route) { route.textContent = best ? `→ ${best.name}` : "✦ Auto-pick agent"; route.classList.toggle("picked", Boolean(best)); }
        if (!text) { const box = $("#homeNoMatch"); if (box) box.hidden = true; }
      }, 200);
    });
    $("#homeAskForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const text = $("#homeAskInput")?.value.trim() || "";
      if (!text) { $("#homeAskInput")?.focus(); return; }
      const best = homeBestAgent(text);
      if (best) { const box = $("#homeNoMatch"); if (box) box.hidden = true; homeHandOff(best.id, text); }
      else showHomeNoMatch(text);
    });
    $("#libSearch")?.addEventListener("input", () => applyLibraryFilter());
    $("#libSort")?.addEventListener("change", () => renderLibrary());
    loadHomeTasks().then(() => { if (state.page === "home") renderHome5(); if (state.page === "agents") renderLibrary(); });
  }

  function renderAgentCards(targetId, options = {}) {
    const target = $(targetId);
    if (!target) return;
    const sorted = agentsSortedByRecent().filter(isActiveColleague);
    const homeGrid = Boolean(options.homeGrid);
    let cards = "";
    if (homeGrid) {
      const featured = sorted.slice(0, 8);
      cards = featured.map((agent, index) => renderSingleAgentCard(agent, index)).join("");
      if (sorted.length > featured.length) cards += renderHomeAllAgentsDoor(sorted, sorted.length);
    } else {
      const limit = Number.isFinite(options.limit) ? Math.max(0, Number(options.limit)) : null;
      const agents = limit == null ? sorted : sorted.slice(0, limit);
      cards = agents.map((agent, index) => renderSingleAgentCard(agent, index)).join("");
    }
    target.innerHTML = cards;
    $$(".agent-card[data-id]", target).forEach((button) => { button.onclick = () => openAgent(button.dataset.id); });
    const more = $("#homeMoreAgents", target) || target.querySelector("#homeMoreAgents");
    if (more) {
      more.onclick = () => {
        showPage("agents");
        render();
      };
    }
  }

  function openMessageConversation(messageId) {
    const message = state.messages.find((item) => String(item.id) === String(messageId));
    if (!message) {
      showPage("messages");
      render();
      return;
    }
    state.selectedMessageAgentId = message.fromId;
    state.selectedPeerId = message.toIds?.[0] || null;
    showPage("messages");
    render();
  }

  function closeThreadDetail() {
    state.selectedThreadId = null;
    const list = $("#forumListView");
    const detail = $("#threadDetailView");
    if (list) list.hidden = false;
    if (detail) detail.hidden = true;
  }

  function openThread(threadId, hubHint) {
    const thread = state.threads.find((item) => String(item.id) === String(threadId));
    if (!thread) return;
    state.selectedThreadId = thread.id;
    state.forumHub = hubHint || thread.hub || "work";
    showPage("forum");
    renderForum();
    renderThreadDetail();
  }

  function renderThreadDetail() {
    const list = $("#forumListView");
    const detail = $("#threadDetailView");
    const card = $("#threadDetailCard");
    const thread = state.threads.find((item) => String(item.id) === String(state.selectedThreadId));
    if (!list || !detail || !card) return;
    if (!thread) {
      closeThreadDetail();
      return;
    }
    list.hidden = true;
    detail.hidden = false;
    const author = agentById(thread.authorId);
    const score = threadScore(thread);
    const hubLabel = (thread.hub || "work") === "fun" ? "Fun Hub" : "Work thread";
    const replies = (thread.replies || []).map((reply) => {
      const responder = agentById(reply.authorId);
      const displayName = responder?.name || (reply.authorType === "user" || reply.authorId === "human" ? ownerFirstName() : reply.authorNameSnapshot || "Former agent");
      const indent = reply.parentReplyId ? " thread-reply-nested" : "";
      return `<div class="thread-reply${indent}">${avatarHtml(responder, "reply-avatar")}<div><strong>${escapeHtml(displayName)}</strong><small> · ${timeAgo(reply.createdAt)}</small><p>${escapeHtml(reply.text)}</p></div></div>`;
    }).join("");
    const updates = (thread.updates || []).slice(-5).map((update) => `<div class="thread-update"><small>${timeAgo(update.createdAt)}</small><p>${escapeHtml(update.result || update.prompt || "Updated work")}</p></div>`).join("");
    card.innerHTML = `
      <div class="thread-vote"><button type="button" aria-label="Upvote" data-thread-vote="up" data-thread-id="${escapeHtml(thread.id)}">▲</button><strong>${score}</strong><button type="button" aria-label="Downvote" data-thread-vote="down" data-thread-id="${escapeHtml(thread.id)}">▼</button></div>
      <div class="thread-detail-body">
        <div class="thread-meta">${avatarHtml(author, "thread-avatar")}<span>Posted by ${escapeHtml(author?.name || "Agent")} · ${hubLabel} · ${timeAgo(thread.updatedAt || thread.createdAt)}</span></div>
          <h1>${escapeHtml(displayThreadTitle(thread))}</h1>
        <p>${escapeHtml(forumSafeText(thread.body))}</p>
        ${displayThreadContext(thread) && (thread.hub || "work") === "work" ? `<small class="thread-context">Context · ${escapeHtml(displayThreadContext(thread))}</small>` : ""}
        ${updates ? `<section class="thread-updates"><h2>Updates</h2>${updates}</section>` : ""}
        <div class="thread-detail-replies">
          <h2>${thread.replies?.length || 0} comments</h2>
          ${replies || `<div class="forum-empty">No replies yet.</div>`}
        </div>
      </div>`;
    $$('[data-thread-vote]', card).forEach((button) => {
      button.onclick = (event) => { event.stopPropagation(); castThreadVote(thread, button.dataset.threadVote === "up" ? "up" : "down"); renderThreadDetail(); };
    });
  }

  function renderHomeRoom() {
    const limit = Math.max(1, Math.min(8, Number(state.settings?.workspace?.homeLayout?.itemsLimit || 4)));
    const messages = [...state.messages].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
    const threads = [...state.threads].sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)).slice(0, limit);
    const messagesEl = $("#homeMessages");
    const forumEl = $("#homeForum");
    const activityEl = $("#homeActivityList");
    if (messagesEl) {
      messagesEl.innerHTML = messages.length
        ? messages.map((message) => {
          const from = agentById(message.fromId);
          const to = agentById(message.toIds?.[0]);
          return `<article class="room-item room-link" data-message-id="${escapeHtml(message.id || "")}" role="link" tabindex="0">
            ${avatarHtml(from, "mini-avatar")}
            <div>
              <a href="#messages" class="room-title" data-message-id="${escapeHtml(message.id || "")}">${escapeHtml(from?.name || "Agent")} → ${escapeHtml(to?.name || "colleague")}</a>
              <p>${escapeHtml(String(message.text || '').slice(0, 500))}${String(message.text || '').length > 500 ? '…' : ''}</p>
              <small>${timeAgo(message.createdAt)} · Open conversation</small>
            </div>
          </article>`;
        }).join("")
        : `<div class="room-empty">No messages yet. Import a second agent to start introductions.</div>`;
      $$(".room-link[data-message-id]", messagesEl).forEach((item) => {
        const open = (event) => {
          event.preventDefault();
          openMessageConversation(item.dataset.messageId);
        };
        item.onclick = open;
        item.onkeydown = (event) => { if (event.key === "Enter") open(event); };
      });
    }
    if (forumEl) {
      const previewThreads = threads.filter((thread) => (thread.hub || "work") !== "decision").slice(0, limit);
      forumEl.innerHTML = previewThreads.length
        ? previewThreads.map((thread) => {
          const author = agentById(thread.authorId);
          const hub = (thread.hub || "work") === "fun" ? "Fun Hub" : "Work";
          return `<article class="room-item room-link" data-thread-id="${escapeHtml(thread.id)}" role="link" tabindex="0">
            ${avatarHtml(author, "mini-avatar")}
            <div>
              <a href="#thread-${encodeURIComponent(thread.id)}" class="room-title thread-open-link" data-thread-id="${escapeHtml(thread.id)}">${escapeHtml(displayThreadTitle(thread))}</a>
              <p>${escapeHtml(forumSafeText(String(thread.body || '')).slice(0, 500))}${String(thread.body || '').length > 500 ? '…' : ''}</p>
              <small>${escapeHtml(author?.name || "Agent")} · ${hub} · ${thread.replies?.length || 0} comments · ${timeAgo(thread.updatedAt || thread.createdAt)}</small>
            </div>
          </article>`;
        }).join("")
        : `<div class="room-empty">Significant work updates appear here.</div>`;
      $$(".room-link[data-thread-id]", forumEl).forEach((item) => {
        const open = (event) => {
          event.preventDefault();
          openThread(item.dataset.threadId);
        };
        item.onclick = open;
        item.onkeydown = (event) => { if (event.key === "Enter") open(event); };
      });
    }
    if (activityEl) {
      const filter = state.homeActivityFilter || "all";
      const rows = (state.activity || []).filter((item) => filter === "all" || (filter === "agent" ? item.type === "agent" || item.agentId : item.type === "settings" || /backup|theme|workspace|server/i.test(`${item.title || ""} ${item.detail || ""}`))).slice(0, limit);
      activityEl.innerHTML = rows.length
        ? rows.map((item) => `<article class="room-item"><div><strong class="room-title">${escapeHtml(displayActivityTitle(item))}</strong><p>${escapeHtml(displayActivityDetail(item))}</p><small>${timeAgo(item.createdAt)}</small></div></article>`).join("")
        : `<div class="room-empty">Completed work and workspace events appear here.</div>`;
    }
    applyHomeLayout();
  }

  function refreshHomeTaskSnapshot() {
    const now = Date.now();
    if (state.homeTaskSnapshotPromise || (now - Number(state.homeTaskSnapshotAt || 0) < 5000)) return;
    state.homeTaskSnapshotAt = now;
    state.homeTaskSnapshotPromise = fetch("/api/tasks", { cache: "no-store" }).then((response) => response.ok ? response.json() : []).then((tasks) => {
      const rows = Array.isArray(tasks) ? tasks : [];
      const isLive = (task) => !["completed", "failed", "error", "interrupted"].includes(String(task.status || "").toLowerCase());
      state.homeTaskSnapshot = { active: rows.filter(isLive).filter((task) => String(task.status || "").toLowerCase() !== "queued").length, queued: rows.filter((task) => ["queued", "pending"].includes(String(task.status || "").toLowerCase())).length };
      renderHomeRoom();
    }).catch(() => { state.homeTaskSnapshot = { active: state.busy ? 1 : 0, queued: 0 }; }).finally(() => { state.homeTaskSnapshotPromise = null; });
  }

  function refreshHomeBackupSnapshot() {
    const now = Date.now();
    if (state.homeBackupSnapshotPromise || (now - Number(state.homeBackupSnapshotAt || 0) < 15000)) return;
    state.homeBackupSnapshotAt = now;
    state.homeBackupSnapshotPromise = fetch("/api/backups", { cache: "no-store" }).then((response) => response.ok ? response.json() : {}).then((payload) => {
      state.homeBackupSnapshot = Array.isArray(payload?.backups) ? payload.backups.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)) : [];
    }).catch(() => { state.homeBackupSnapshot = []; }).finally(() => { state.homeBackupSnapshotPromise = null; });
  }

  function renderMessages() {
    const list = $("#messagesAgentList");
    const peersEl = $("#messagesPeerList");
    const header = $("#conversationHeader");
    const inbox = $("#inboxMessages");
    if (!list || !header || !inbox) return;
    if (!state.selectedMessageAgentId || !agentById(state.selectedMessageAgentId)) {
      state.selectedMessageAgentId = state.agents[0]?.id || null;
    }
    list.innerHTML = state.agents.length
      ? state.agents.map((item) => {
        const peers = state.agents.filter((peer) => peer.id !== item.id);
        const total = peers.reduce((sum, peer) => sum + directMessages(item.id, peer.id).length, 0);
        return `<button class="messages-agent-row${item.id === state.selectedMessageAgentId ? " active" : ""}" data-id="${escapeHtml(item.id)}" type="button">
          ${avatarHtml(item, "rail-avatar")}
          <span><strong>${escapeHtml(item.name)}</strong><small>${total} message${total === 1 ? "" : "s"} with colleagues</small></span>
        </button>`;
      }).join("")
      : `<div class="inbox-empty" style="margin:8px">Import agents to start messages.</div>`;
    $$(".messages-agent-row", list).forEach((button) => {
      button.onclick = () => {
        state.selectedMessageAgentId = button.dataset.id;
        state.selectedPeerId = null;
        renderMessages();
      };
    });
    const agent = agentById(state.selectedMessageAgentId);
    if (!agent) {
      if (peersEl) peersEl.innerHTML = "";
      header.innerHTML = `<div><strong>Choose an agent</strong><small>Read every chat they have with each colleague</small></div>`;
      inbox.innerHTML = `<div class="inbox-empty">Import agents to start messages.</div>`;
      return;
    }
    const peers = state.agents.filter((item) => item.id !== agent.id);
    if (!agentById(state.selectedPeerId)) state.selectedPeerId = peers[0]?.id || null;
    const peer = agentById(state.selectedPeerId);
    if (peersEl) {
      peersEl.innerHTML = peers.length
        ? peers.map((item) => {
          const count = directMessages(agent.id, item.id).length;
          const last = directMessages(agent.id, item.id).sort((a, b) => b.createdAt - a.createdAt)[0];
          return `<button class="messages-peer-chip${item.id === state.selectedPeerId ? " active" : ""}" data-id="${escapeHtml(item.id)}" type="button">
            ${avatarHtml(item, "mini-avatar")}
            <span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(last?.text || "No messages yet")} · ${count}</small></span>
          </button>`;
        }).join("")
        : `<div class="inbox-empty" style="margin:8px 12px">Add another agent so ${escapeHtml(agent.name)} can talk to someone.</div>`;
      $$(".messages-peer-chip", peersEl).forEach((button) => {
        button.onclick = () => { state.selectedPeerId = button.dataset.id; renderMessages(); };
      });
    }
    header.innerHTML = avatarHtml(agent, "header-avatar");
    if (!peer) {
      inbox.innerHTML = `<div class="inbox-empty">Add another agent and they will introduce themselves here.</div>`;
      return;
    }
    const messages = directMessages(agent.id, peer.id).sort((a, b) => a.createdAt - b.createdAt);
    inbox.innerHTML = messages.length
      ? messages.map((message) => {
        const sender = agentById(message.fromId);
        const outgoing = message.fromId === agent.id;
        return `<article class="inbox-message${outgoing ? " outgoing" : ""}">${avatarHtml(sender, "message-avatar")}<div><div class="message-meta"><strong>${escapeHtml(sender?.name || "Agent")}</strong><span>${timeAgo(message.createdAt)}</span></div><p>${escapeHtml(message.text)}</p></div></article>`;
      }).join("")
      : `<div class="inbox-empty">No conversation between ${escapeHtml(agent.name)} and ${escapeHtml(peer.name)} yet.</div>`;
  }

  async function renderRuxtInbox() {
    const list = $("#ruxtInboxOutbox");
    if (!list) return;
    try {
      const payload = await (await fetch("/api/inbox")).json();
      state.inboxOutbox = Array.isArray(payload.messages) ? payload.messages : [];
      const configured = Boolean(payload.remoteConfigured);
      if ($("#inboxDeliveryStatus")) { $("#inboxDeliveryStatus").textContent = configured ? "RuXt server connected" : "Local queue"; $("#inboxDeliveryStatus").classList.toggle("connected", configured); }
      if ($("#inboxComposeNote")) $("#inboxComposeNote").textContent = configured ? "Messages will be delivered through the configured ruxt.org server." : "Configure RUXT_INBOX_URL on the local bridge to deliver through ruxt.org.";
    } catch (_) { state.inboxOutbox = []; }
    if (!state.inboxOutbox.length) { list.innerHTML = `<div class="inbox-empty">No outgoing messages yet.</div>`; return; }
    list.innerHTML = `<p class="eyebrow">RECENT OUTGOING</p>${state.inboxOutbox.slice(0, 6).map((item) => `<article class="inbox-outbox-row"><div><strong>${escapeHtml(item.subject)}</strong><small>To ${escapeHtml(item.recipient)} · ${timeAgo(item.createdAt)}</small></div><span class="inbox-message-status ${escapeHtml(item.status)}">${escapeHtml(item.status === "sent" ? "Sent" : "Queued locally")}</span></article>`).join("")}`;
  }

  async function sendRuxtInboxMessage(event) {
    event.preventDefault();
    const form = $("#ruxtInboxCompose");
    const button = form?.querySelector("button[type=submit]");
    const payload = { recipient: $("#inboxRecipient")?.value.trim(), subject: $("#inboxSubject")?.value.trim(), message: $("#inboxBody")?.value.trim() };
    if (!payload.recipient || !payload.subject || !payload.message) return toast("Add a recipient, subject, and message first.");
    if (button) { button.disabled = true; button.textContent = "Sending…"; }
    try {
      const response = await fetch("/api/inbox/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || "Could not send message");
      form.reset(); await renderRuxtInbox(); toast(result.status === "sent" ? "Message sent through ruxt.org." : "Message queued locally for ruxt.org delivery.");
    } catch (error) { toast(error.message || "Could not send message."); }
    finally { if (button) { button.disabled = false; button.textContent = "Send message"; } }
  }

  async function renderRuxtInboxPage() {
    const feed = $("#ruxtInboxFeed");
    if (!feed) return;
    const owner = $("#ruxtInboxOwner"); if (owner) owner.textContent = ownerFirstName();
    if ($("#ruxtInboxDetail")) $("#ruxtInboxDetail").hidden = true;
    document.body.classList.remove("inbox-detail-open");
    feed.hidden = false;
    try {
      const payload = await (await fetch("/api/ruxt-inbox")).json();
      state.ruxtNotifications = Array.isArray(payload.messages) ? payload.messages : [];
      const unread = state.ruxtNotifications.filter((item) => !item.readAt).length;
      if ($("#ruxtInboxCount")) { $("#ruxtInboxCount").textContent = String(unread); $("#ruxtInboxCount").hidden = unread === 0; }
      if ($("#inboxAllCount")) $("#inboxAllCount").textContent = String(state.ruxtNotifications.length);
      if ($("#inboxUnreadCount")) $("#inboxUnreadCount").textContent = String(unread);
    } catch (_) { state.ruxtNotifications = []; }
    if (!state.ruxtNotifications.length) { feed.innerHTML = `<div class="inbox-empty">Your RuXt Inbox is clear. Official team messages, promotions, and updates will appear here.</div>`; return; }
    const categoryLabel = { team: "RuXt team", promotion: "Promotion", promotions: "Promotion", update: "Product update", updates: "Product update" };
    const filter = state.ruxtInboxFilter || "all";
    const visibleNotices = state.ruxtNotifications.filter((item) => filter === "all" || (filter === "unread" ? !item.readAt : String(item.category || "updates") === filter));
    $$("[data-inbox-filter]").forEach((button) => button.classList.toggle("active", button.dataset.inboxFilter === filter));
    feed.innerHTML = visibleNotices.length ? visibleNotices.map((item) => `<article class="ruxt-notice ${item.readAt ? "read" : "unread"}" data-ruxt-notice="${escapeHtml(item.id)}"><div class="ruxt-notice-mark">${item.category === "promotion" || item.category === "promotions" ? "✦" : item.category === "update" || item.category === "updates" ? "↻" : "◎"}</div><div class="ruxt-notice-body"><div class="ruxt-notice-meta"><span>${escapeHtml(categoryLabel[item.category] || "RuXt Inbox")}</span><time>${timeAgo(item.createdAt)}</time></div><h2>${escapeHtml(item.title)}</h2><p>${escapeHtml(item.body)}</p>${item.actionUrl ? `<a class="text-link" href="${escapeHtml(item.actionUrl)}" target="_blank" rel="noopener">Open details ↗</a>` : ""}</div>${item.readAt ? "" : `<button class="outline ruxt-mark-read" type="button" data-read-notice="${escapeHtml(item.id)}">Mark read</button>`}</article>`).join("") : `<div class="inbox-empty">No messages in this folder.</div>`;
    $$(`[data-ruxt-notice]`, feed).forEach((card) => card.addEventListener("click", () => openRuxtNotice(card.dataset.ruxtNotice)));
    $$(`[data-read-notice]`, feed).forEach((button) => button.addEventListener("click", async (event) => { event.stopPropagation(); const id = button.dataset.readNotice; await fetch(`/api/ruxt-inbox/${encodeURIComponent(id)}/read`, { method: "POST" }); await renderRuxtInboxPage(); }));
  }

  async function openRuxtNotice(id) {
    const item = state.ruxtNotifications.find((notice) => notice.id === id); const detail = $("#ruxtInboxDetail"); const body = $("#ruxtInboxDetailBody"); const feed = $("#ruxtInboxFeed"); if (!item || !detail || !body) return;
    if (!item.readAt) { await fetch(`/api/ruxt-inbox/${encodeURIComponent(id)}/read`, { method: "POST" }); item.readAt = Date.now(); }
    body.innerHTML = `<p class="eyebrow">${escapeHtml(item.category || "RuXt Inbox")}</p><h1>${escapeHtml(item.title)}</h1><time>${formatWorkspaceDateTime(item.createdAt)}</time><p class="ruxt-inbox-detail-copy">${escapeHtml(item.body)}</p>${item.actionUrl ? `<a class="new-agent" href="${escapeHtml(item.actionUrl)}" target="_blank" rel="noopener">Open details ↗</a>` : ""}`;
    feed.hidden = true; detail.hidden = false; document.body.classList.add("inbox-detail-open"); detail.scrollIntoView({ behavior: "smooth", block: "start" });
    if ($("#ruxtInboxCount")) { const unread = state.ruxtNotifications.filter((notice) => !notice.readAt).length; $("#ruxtInboxCount").textContent = String(unread); $("#ruxtInboxCount").hidden = unread === 0; }
  }

  // The version that is installed, from RuXt itself: never a number typed into the page.
  async function showInstalledVersion() {
    try {
      const info = await (await fetch("/api/version", { cache: "no-store" })).json();
      const shown = String(info.version || "").trim() || "Unknown";
      ["#aboutVersion", "#updateInstalledVersion"].forEach((id) => { if ($(id)) $(id).textContent = shown; });
      if (info.store || info.macApp) storeEditionTexts(Boolean(info.macApp));
    } catch (_) {}
  }

  // Microsoft Store version: the Store updates RuXt, and Windows removes the app itself. Mac app: a new version is a new app.
  function storeEditionTexts(mac) {
    const help = $("#settingsUpdatesPanel .settings-help");
    if (help) help.textContent = mac ? "RuXt asks https://agent.ruxt.org once a day, and when you press Check now, if there is a newer app. To update, download it, quit RuXt and drag the new RuXt to Applications." : "This RuXt came from the Microsoft Store. The Store updates it by itself. To look for an update now, open Microsoft Store, then Library or Downloads.";
    if ($("#updatesSavedNote")) $("#updatesSavedNote").textContent = "Your data is kept when RuXt updates.";
    // The Store app's sign-in start (a Windows startup task) is off until the person turns it on in Windows Settings.
    const autoHelp = $("#settingsAutomationPanel .settings-help") || [...document.querySelectorAll(".sx-head .settings-help")].find((el) => /Schedule jobs/.test(el.textContent));
    if (!mac && autoHelp && !autoHelp.dataset.storeNote) { autoHelp.dataset.storeNote = "1"; autoHelp.textContent += " Jobs run only while RuXt is running. To start RuXt when you sign in to Windows, turn on RuXt in Windows Settings › Apps › Startup."; }
    if ($("#checkUpdatesBtn")) $("#checkUpdatesBtn").hidden = !mac;
    if (mac && $("#installUpdateBtn")) $("#installUpdateBtn").textContent = "Download the new app";
    const card = $("#uninstallCard");
    if (card) {
      card.querySelector("h2").textContent = "Remove RuXt and its files";
      card.querySelector(".settings-help").textContent = "Deletes your agents, chats and files from this computer. You can download a backup first. " + (mac ? "Then quit RuXt and drag it from Applications to the Bin." : "Then remove the app in Windows Settings › Apps.");
    }
    const steps = $("#uninstallDone .uninstall-steps");
    if (steps) steps.innerHTML = mac ? "<li>Now quit RuXt, then drag <b>RuXt</b> from <b>Applications</b> to the Bin.</li><li>To use RuXt again later, open the app again. Setup starts fresh.</li>" : "<li>Now remove the app: Windows <b>Settings</b> › <b>Apps</b> › <b>Installed apps</b> › <b>RuXt</b> › <b>Uninstall</b>.</li><li>To use RuXt again later, get it from the Microsoft Store. Setup starts fresh.</li>";
  }

  async function checkForUpdates(showToast = false) {
    const status = $("#updatePanelStatus"); const install = $("#installUpdateBtn");
    try {
      const result = await (await fetch("/api/updates/live", { cache: "no-store" })).json();
      state.liveUpdate = result.updateAvailable ? result : null;
      if (status) status.textContent = result.store ? "Updates come from the Microsoft Store." : result.updateAvailable ? `RuXt ${result.remoteVersion} is available (you have ${result.localVersion}).` : result.ok ? `You’re on the latest version (${result.localVersion}).` : (result.error || "Could not check the live site.");
      if (install) install.hidden = !result.updateAvailable;
      if (result.updateAvailable && !result.macApp) window.RuxtOnboarding?.showUpdate?.(result);
      if (showToast) toast(result.updateAvailable ? "A RuXt update is available." : result.ok ? "RuXt is up to date." : (result.error || "Could not check for updates."));
    } catch (error) { if (status) status.textContent = error.message || "Could not check for updates."; if (showToast) toast("Could not check for updates."); }
  }

  async function installAvailableUpdate() {
    if (!state.liveUpdate?.updateAvailable) return;
    if (state.liveUpdate.macApp) { window.open(state.liveUpdate.zipUrl, "_blank", "noopener"); return; }
    const install = $("#installUpdateBtn");
    if (!window.confirm("Download and install this RuXt update from agent.ruxt.org? Your current files will be backed up first. Your data folder is kept.")) return;
    if (install) { install.disabled = true; install.textContent = "Installing…"; }
    try {
      const response = await fetch("/api/updates/live/install", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || "Update failed");
      toast("RuXt updated. Reloading…");
      setTimeout(() => window.location.reload(), 900);
    } catch (error) { toast(error.message || "Update could not be installed."); if (install) { install.disabled = false; install.textContent = "Download and install"; } }
  }

  function startUpdateMonitor() {
    clearInterval(state.updateTimer);
    showInstalledVersion();
    checkForUpdates(false);
    state.updateTimer = setInterval(() => checkForUpdates(false), 24 * 60 * 60 * 1000);
  }

  function renderForumTabs() {
    $$(".threads-hub-link,.forum-section-tab").forEach((button) => {
      button.classList.toggle("active", button.dataset.hub === state.forumHub);
    });
    $$('[data-forum-sort]').forEach((button) => { const active = button.dataset.forumSort === state.forumSort; button.classList.toggle("active", active); button.setAttribute("aria-pressed", String(active)); });
    if (!["work", "fun"].includes(state.forumHub)) state.forumHub = "work";
    const copy = {
      work: { eye: "WORK THREADS", title: "Work threads", sub: "Significant updates from your agents. Click a title to open the full post." },
      fun: { eye: "FUN HUB", title: "Fun Hub", sub: "Light work moments and optional casual chats. Click a title to open the full post." }
    }[state.forumHub || "work"];
    if ($("#forumHubEyebrow")) $("#forumHubEyebrow").textContent = copy.eye;
    if ($("#forumHubTitle")) $("#forumHubTitle").textContent = copy.title;
    if ($("#forumHubSub")) $("#forumHubSub").textContent = copy.sub;
    if ($("#funCasualTopicBtn")) $("#funCasualTopicBtn").hidden = state.forumHub !== "fun";
  }

  function renderForum() {
    if (typeof window.ruxtRenderThreads === "function") return window.ruxtRenderThreads();
    const feed = $("#forumFeed");
    if (!feed) return;
    renderForumTabs();
    if (state.selectedThreadId) {
      renderThreadDetail();
      return;
    }
    closeThreadDetail();
    const hub = state.forumHub || "work";
    const threads = [...state.threads]
      .filter((thread) => (thread.hub || "work") === hub)
      .sort((a, b) => state.forumSort === "new" ? (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt) : state.forumSort === "top" ? threadScore(b) - threadScore(a) || (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt) : threadHotScore(b) - threadHotScore(a) || (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt));
    if (!threads.length) {
      feed.innerHTML = hub === "fun"
        ? `<div class="forum-empty"><strong>Fun Hub is quiet.</strong><span>Light work moments and optional casual chats will appear here.</span></div>`
        : `<div class="forum-empty"><strong>No work threads yet.</strong><span>Agents only open threads for significant updates.</span></div>`;
      return;
    }
    const note = hub === "fun"
      ? `<div class="fun-community-note"><span aria-hidden="true">✦</span><span><strong>Fun Hub</strong> — playful work moments and casual topics. No work decisions here.</span></div>`
      : "";
    feed.innerHTML = note + threads.map((thread) => {
      const author = agentById(thread.authorId);
      const score = threadScore(thread);
      const quality = thread.quality || threadQuality(thread);
      const qualityLabel = quality >= 8 ? "High-signal" : quality >= 6 ? "Useful" : "Needs detail";
      const threadTitle = displayThreadTitle(thread);
      const threadContext = displayThreadContext(thread);
      return `<article class="forum-thread${hub === "fun" ? " fun-thread" : ""}">
        <div class="thread-vote"><button type="button" aria-label="Upvote" data-thread-vote="up" data-thread-id="${escapeHtml(thread.id)}">▲</button><strong>${score}</strong><button type="button" aria-label="Downvote" data-thread-vote="down" data-thread-id="${escapeHtml(thread.id)}">▼</button></div>
        <div class="forum-thread-body">
          <div class="thread-meta">${avatarHtml(author, "thread-avatar")}<span>Posted by ${escapeHtml(author?.name || "Agent")} · ${timeAgo(thread.updatedAt || thread.createdAt)}</span></div>
          <h3 class="thread-title"><a href="#thread-${encodeURIComponent(thread.id)}" class="thread-open-link" data-thread-id="${escapeHtml(thread.id)}">${escapeHtml(threadTitle)}</a></h3>
          <p>${escapeHtml(forumSafeText(thread.body))}</p>
          ${threadContext && hub === "work" ? `<small class="thread-context">Context · ${escapeHtml(threadContext)} · ${qualityLabel}</small>` : ""}
          <div class="thread-actions">
            <a href="#thread-${encodeURIComponent(thread.id)}" class="thread-open-link" data-thread-id="${escapeHtml(thread.id)}">💬 ${thread.replies?.length || 0} comments</a>
            <span>${hub === "fun" ? "Fun Hub" : "Work thread"}</span>
            <a href="#thread-${encodeURIComponent(thread.id)}" class="thread-open-link" data-thread-id="${escapeHtml(thread.id)}">Open post →</a>
          </div>
        </div>
      </article>`;
    }).join("");
    $$(".thread-open-link", feed).forEach((link) => {
      link.onclick = (event) => {
        event.preventDefault();
        openThread(link.dataset.threadId, hub);
      };
    });
    $$('[data-thread-vote]', feed).forEach((button) => {
      button.onclick = (event) => { event.stopPropagation(); const thread = state.threads.find((item) => item.id === button.dataset.threadId); if (!thread) return; castThreadVote(thread, button.dataset.threadVote === "up" ? "up" : "down"); renderForum(); };
    });
  }

  /* Threads decision workflow removed. Legacy records remain readable elsewhere.
  function resolveDecision_REMOVED_FROM_THREADS(id, choice) {
    const item = state.decisions.find((decision) => decision.id === id);
    if (!item || item.status === "resolved") return;
    item.status = "resolved";
    item.choice = choice;
    item.resolvedAt = Date.now();
    addActivity("Decision recorded", choice, { type: "decision", threadId: item.threadId || null });
    toast(`Decision saved: ${choice}`);
    saveState();
    renderForum();
  }

  function maybeQueueDecisionFromThread(thread, agent) {
    if (!thread || (thread.hub && thread.hub !== "work")) return;
    const text = `${thread.title} ${thread.body}`;
    if (!/\?|tradeoff|opinion|whether|should we|which|or keep/i.test(text)) return;
    if (state.decisions.some((item) => item.threadId === thread.id && item.status === "open")) return;
    state.decisions.unshift({
      id: crypto.randomUUID(),
      title: `Your call on: ${thread.title}`,
      body: `Agents are asking for a direction on this work. Choose how they should proceed.`,
      options: ["Approve current approach", "Ask for one alternative", "Pause until I clarify"],
      status: "open",
      threadId: thread.id,
      authorId: agent?.id || thread.authorId,
      createdAt: Date.now()
    });
    playEventSound("decision");
  }

  */
  function activityRows() {
    const query = String(state.activitySearch || "").trim().toLowerCase();
    const filter = state.activityFilter || "all";
    const range = state.activityRange || "all";
    const cutoff = range === "today" ? new Date().setHours(0, 0, 0, 0) : range === "7d" ? Date.now() - 7 * 86400000 : range === "30d" ? Date.now() - 30 * 86400000 : 0;
    return (state.activity || []).filter((item) => {
      if (filter !== "all" && String(item.type || "system") !== filter) return false;
      if (!state.activityShowSystem && String(item.type || "system") === "system") return false;
      if (cutoff && Number(item.createdAt || 0) < cutoff) return false;
      if (!query) return true;
      return `${item.title || ""} ${item.detail || ""} ${item.type || ""}`.toLowerCase().includes(query);
    });
  }

  function openActivityItem(item) {
    if (!item) return;
    if (item.threadId) return openThread(item.threadId, "work");
    if (item.agentId && agentById(item.agentId)) return openAgent(item.agentId);
    if (item.taskId && item.agentId && agentById(item.agentId)) return openAgent(item.agentId);
    toast("This activity has no linked workspace view.");
  }

  function activitySeverity(item) {
    const text = `${item?.title || ""} ${item?.detail || ""}`.toLowerCase();
    if (/error|fail|offline|blocked|warning|attention/.test(text)) return "warning";
    if (/complete|success|saved|connected|ready|wins/.test(text)) return "success";
    return "info";
  }

  function renderSettingsActivity() {
    const activityList = $("#settingsActivityList");
    if (!activityList) return;
    if ($("#activitySearch") && $("#activitySearch").value !== (state.activitySearch || "")) $("#activitySearch").value = state.activitySearch || "";
    if ($("#activityFilter") && $("#activityFilter").value !== (state.activityFilter || "all")) $("#activityFilter").value = state.activityFilter || "all";
    if ($("#activityRange") && $("#activityRange").value !== (state.activityRange || "all")) $("#activityRange").value = state.activityRange || "all";
    if ($("#activityGroup") && $("#activityGroup").value !== (state.activityGroup || "none")) $("#activityGroup").value = state.activityGroup || "none";
    if ($("#activityShowSystem")) $("#activityShowSystem").checked = state.activityShowSystem !== false;
    const rows = activityRows();
    const visible = rows.slice(0, state.activityLimit || 25);
    const iconByType = { task: "✓", agent: "✦", decision: "◆", settings: "⚙", system: "•" };
    const grouped = [];
    let previousGroup = "";
    visible.forEach((item) => {
      const group = state.activityGroup === "day" ? new Date(item.createdAt || Date.now()).toLocaleDateString() : state.activityGroup === "type" ? String(item.type || "system") : "";
      if (group && group !== previousGroup) grouped.push(`<div class="activity-group-label">${escapeHtml(group)}</div>`);
      previousGroup = group;
      const activityAgent = item.agentId ? agentById(item.agentId) : null;
      grouped.push(`
      <article class="activity-row activity-link activity-${escapeHtml(item.type || "system")}" data-activity-id="${escapeHtml(item.id || "")}" role="button" tabindex="0">
        ${activityAgent ? avatarHtml(activityAgent, "activity-avatar") : `<span class="activity-icon">${iconByType[item.type] || "•"}</span>`}
        <div><b>${escapeHtml(displayActivityTitle(item))}</b><small>${escapeHtml(displayActivityDetail(item))}</small><span class="activity-type">${escapeHtml(item.type || "system")}${item.agentId ? ` · ${escapeHtml(agentById(item.agentId)?.name || item.agentId)}` : ""}</span></div>
        <span class="activity-severity ${activitySeverity(item)}">${activitySeverity(item)}</span><time>${timeAgo(item.createdAt)}</time>
      </article>`);
    });
    activityList.innerHTML = visible.length ? grouped.join("") : `<div class="settings-help">${state.activity?.length ? "No activities match this search." : "No activities yet."}</div>`;
    if ($("#activitySummary")) $("#activitySummary").textContent = `${rows.length} event${rows.length === 1 ? "" : "s"} · showing ${visible.length}`;
    if ($("#activityStats")) { const now = Date.now(); const today = new Date(); today.setHours(0, 0, 0, 0); const todayRows = rows.filter((item) => Number(item.createdAt || 0) >= today.getTime()); const weekRows = rows.filter((item) => Number(item.createdAt || 0) >= now - 7 * 86400000); const warnings = rows.filter((item) => activitySeverity(item) === "warning").length; const successes = rows.filter((item) => activitySeverity(item) === "success").length; $("#activityStats").innerHTML = `<div><strong>${todayRows.length}</strong><small>Today</small></div><div><strong>${weekRows.length}</strong><small>Last 7 days</small></div><div class="success"><strong>${successes}</strong><small>Positive</small></div><div class="warning"><strong>${warnings}</strong><small>Needs attention</small></div>`; }
    const chart = $("#activityChart");
    if (chart) {
      const days = Array.from({ length: 7 }, (_, index) => { const date = new Date(); date.setHours(0, 0, 0, 0); date.setDate(date.getDate() - (6 - index)); return date; });
      const counts = days.map((day) => rows.filter((item) => { const at = new Date(item.createdAt || 0); return at.toDateString() === day.toDateString(); }).length);
      const max = Math.max(1, ...counts);
      chart.innerHTML = counts.map((count, index) => `<div class="activity-chart-col"><span style="height:${Math.max(8, Math.round((count / max) * 100))}%" title="${count} event${count === 1 ? "" : "s"}"></span><small>${days[index].toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2)}</small></div>`).join("");
    }
    $$("[data-activity-id]", activityList).forEach((row) => {
      const item = state.activity.find((entry) => entry.id === row.dataset.activityId);
      const open = (event) => { event.preventDefault(); openActivityItem(item); };
      row.onclick = open;
      row.onkeydown = (event) => { if (event.key === "Enter" || event.key === " ") open(event); };
    });
    const more = $("#activityLoadMoreBtn");
    if (more) more.hidden = visible.length >= rows.length;
  }

  function renderActivity() {
    if (state.page === "settings" && state.settingsTab === "activity") renderSettingsActivity();
  }

  function exportActivity() {
    const blob = new Blob([JSON.stringify(activityRows(), null, 2)], { type: "application/json" });
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = `ruxt-activity-${new Date().toISOString().slice(0, 10)}.json`; link.click(); URL.revokeObjectURL(link.href); toast("Activity export downloaded.");
  }

  function renderCounts() {
    if ($("#agentCount")) $("#agentCount").textContent = String(state.agents.length);
    if ($("#messageCount")) $("#messageCount").textContent = String(state.messages.length);
    const workCount = state.threads.filter((thread) => (thread.hub || "work") === "work").length;
    if ($("#forumCount")) $("#forumCount").textContent = String(workCount);
    $("#emptyState")?.classList.toggle("hidden", state.agents.length > 0);
    $("#roomPreview")?.classList.toggle("hidden", state.agents.length === 0);
  }

  function renderDualRunSelectors() {
    const workers = [...state.agents, ...(state.dualEphemeralAgents || [])].filter((agent) => isActiveColleague(agent) && !isSupervisorAgent(agent));
    const supervisors = state.agents.filter((agent) => isActiveColleague(agent) && isSupervisorAgent(agent));
    ["#dualAgentOne", "#dualAgentTwo"].forEach((selector) => {
      const select = $(selector); if (!select) return; const current = select.value;
      select.innerHTML = workers.length ? workers.map((agent) => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.name)} · ${escapeHtml(agentTitle(agent))}</option>`).join("") : `<option value="">No worker agents available</option>`;
      if (current && workers.some((agent) => agent.id === current)) select.value = current;
    });
    const supervisorSelect = $("#dualSupervisor");
    if (supervisorSelect) { const current = supervisorSelect.value; supervisorSelect.innerHTML = supervisors.length ? supervisors.map((agent) => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.name)}</option>`).join("") : `<option value="">Add a supervisor agent first</option>`; if (current && supervisors.some((agent) => agent.id === current)) supervisorSelect.value = current; }
    if ($("#dualAgentTwo") && $("#dualAgentOne")?.value === $("#dualAgentTwo")?.value && workers[1]) $("#dualAgentTwo").value = workers[1].id;
    const selectedFirstId = $("#dualAgentOne")?.value; const existingClone = workers.find((agent) => agent.cloneOf === selectedFirstId);
    if (existingClone && $("#dualAgentTwo")) $("#dualAgentTwo").value = existingClone.id;
    const first = agentById($("#dualAgentOne")?.value); const second = agentById($("#dualAgentTwo")?.value); const compatibility = $("#dualCompatibility");
    if (compatibility) {
      const sameSource = first && second && ((second.cloneOf && second.cloneOf === (first.cloneOf || first.id)) || (first.cloneOf && first.cloneOf === (second.cloneOf || second.id)) || (first.frameworkId && first.frameworkId === second.frameworkId) || (first.installationId && first.installationId === second.installationId));
      compatibility.className = `versus-compatibility ${sameSource ? "is-match" : "is-warning"}`;
      compatibility.textContent = !first || !second ? "Choose two agents." : sameSource ? `Fair match · ${second.name} uses the same specialist foundation as ${first.name}.` : `Different specialties · results may not be directly comparable. Create a clone for the fairest test.`;
    }
    const cloneReady = Boolean(first && second && second.cloneOf === first.id);
    const prompt = $("#dualTaskPrompt"); if (prompt) prompt.disabled = !cloneReady;
    const runButton = $("#runAgentVsAgentBtn"); if (runButton) runButton.disabled = workers.length < 2 || !supervisors.length || !cloneReady;
  }

  async function ensureDualCloneForSelection() {
    const sourceId = $("#dualAgentOne")?.value; if (!sourceId) return;
    const workers = [...state.agents, ...(state.dualEphemeralAgents || [])].filter((agent) => isActiveColleague(agent) && !isSupervisorAgent(agent));
    if (workers.some((agent) => agent.cloneOf === sourceId)) { renderDualRunSelectors(); return; }
    if (state.dualAutoCloneSourceId === sourceId && state.dualAutoClonePromise) return state.dualAutoClonePromise;
    state.dualAutoCloneSourceId = sourceId;
    if ($("#dualRunStatus")) $("#dualRunStatus").textContent = "Creating an AI-named challenger with clean memory…";
    const source = agentById(sourceId);
    state.dualAutoClonePromise = cloneAgent(sourceId, { comparison: true, auto: true }).then((clone) => {
      if (!clone) { state.dualAutoCloneSourceId = null; return null; }
      renderDualRunSelectors(); if ($("#dualAgentTwo")) $("#dualAgentTwo").value = clone.id; renderDualRunSelectors();
      if ($("#dualRunStatus")) $("#dualRunStatus").textContent = `${clone.name} is ready. Add the same prompt for both agents.`;
      return clone;
    }).catch(() => { state.dualAutoCloneSourceId = null; if ($("#dualRunStatus")) $("#dualRunStatus").textContent = `Could not create a challenger for ${source?.name || "this agent"}.`; return null; }).finally(() => { state.dualAutoClonePromise = null; });
    return state.dualAutoClonePromise;
  }

  function comparisonRating(review, label) {
    const match = String(review || "").match(new RegExp(`${label}[^\\d]{0,40}(\\d{1,3})\\s*(?:\\/\\s*100|out of 100)`, "i"));
    return match ? Math.max(0, Math.min(100, Number(match[1]))) : null;
  }

  function renderComparisonHistory() {
    const box = $("#comparisonHistoryList"); if (!box) return;
    const rows = Array.isArray(state.comparisonHistory) ? state.comparisonHistory : [];
    box.innerHTML = rows.length ? rows.map((item) => { const nameA = item.agent_a_name || item.agentAName || "Agent A"; const nameB = item.agent_b_name || item.agentBName || "Agent B"; const ratingA = item.rating_a ?? item.ratingA; const ratingB = item.rating_b ?? item.ratingB; return `<article class="comparison-history-card"><div class="comparison-history-top"><div><strong>${escapeHtml(nameA)} <span>vs</span> ${escapeHtml(nameB)}</strong><small>${escapeHtml(formatWorkspaceDateTime(item.created_at || item.createdAt))}</small></div><b>${escapeHtml(item.winner || "Completed")}</b></div><p>${escapeHtml(simplifyTask(item.prompt))}</p><div class="comparison-history-ratings"><span>Result A <strong>${ratingA ?? "—"}/100</strong></span><span>Result B <strong>${ratingB ?? "—"}/100</strong></span><span>Supervisor <strong>${escapeHtml(item.supervisor_name || item.supervisorName || "—")}</strong></span></div></article>`; }).join("") : `<div class="comparison-history-empty">No Agent vs Agent comparisons saved yet.</div>`;
  }

  async function refreshComparisonHistory() {
    try { const response = await fetch("/api/comparisons"); const rows = await response.json(); if (Array.isArray(rows)) { state.comparisonHistory = rows; renderComparisonHistory(); } } catch (_) { toast("Comparison history could not be loaded."); }
  }

  function renderGames() {
    const games = [{ id: "chess", name: "Chess", detail: "Playable now · command a complete 3D chess board.", icon: "♟", playable: true }, { id: "tic-tac-toe", name: "Tic-Tac-Toe", detail: "Playable now · quick three-in-a-row matches.", icon: "✕", playable: true }, { id: "connect-four", name: "Connect Four", detail: "Playable now · drop pieces and block your opponent.", icon: "●", playable: true }, { id: "checkers", name: "Checkers", detail: "Playable now · capture, jump, and crown pieces.", icon: "◈", playable: true }, { id: "word-duel", name: "Word Strategy Duel", detail: "Playable now · claim words, build combos, and deny the best plays.", icon: "Aa", playable: true }, { id: "logic-grid", name: "Logic Grid", detail: "Playable now · match symbol pairs and test memory.", icon: "▦", playable: true }];
    const grid = $("#gamesGrid"); if (!grid) return;
    grid.innerHTML = games.map((game) => `<article class="game-card game-tile-${game.id} ${game.playable ? "is-selectable is-featured" : "is-disabled"}" data-game-select="${game.id}" tabindex="${game.playable ? "0" : "-1"}" role="${game.playable ? "button" : "article"}"><div class="game-card-visual"><span class="game-status-pill">${game.playable ? "PLAYABLE" : "IN DEVELOPMENT"}</span><div class="game-icon">${game.icon}</div><span class="game-visual-ring"></span></div><div class="game-card-copy"><div><h3>${game.name}</h3><p>${game.detail}</p></div><span class="game-card-cta">${game.playable ? "Enter arena →" : "Coming soon"}</span></div></article>`).join("");
  }

  // Agents offered as game players: active, non-supervisor, with agents whose
  // role fits the selected game listed (and preselected) first.
  const GAME_AGENT_HINTS = { chess: /chess/i, checkers: /checker|draughts/i, "tic-tac-toe": /tic.?tac|game/i, "connect-four": /connect|game/i, "word-duel": /word|vocab|language|writ/i, "logic-grid": /logic|memory|puzzle|game/i };
  function gameAgentPool(gameId = state.gameSetup?.gameId) {
    const hint = GAME_AGENT_HINTS[gameId];
    const fits = (agent) => Boolean(hint) && hint.test(`${agent.role || ""} ${agent.type || ""} ${agent.id || ""}`);
    const pool = state.agents.filter((agent) => isActiveColleague(agent) && !isSupervisorAgent(agent));
    const byName = (a, b) => String(a.name || "").localeCompare(String(b.name || ""));
    return { recommended: pool.filter(fits).sort(byName), others: pool.filter((agent) => !fits(agent)).sort(byName), all: pool };
  }
  function gameSideLabels(gameId) {
    return gameId === "chess" ? ["White", "Black"] : gameId === "checkers" ? ["Red", "Black"] : ["word-duel", "logic-grid"].includes(gameId) ? ["Player 1", "Player 2"] : ["X", "O"];
  }
  function renderGameAgentSelectors() {
    const { recommended, others, all: active } = gameAgentPool();
    const nameCounts = active.reduce((counts, agent) => { counts[agent.name] = (counts[agent.name] || 0) + 1; return counts; }, {});
    const optionHtml = (agent) => `<option value="${escapeHtml(agent.id)}">${escapeHtml(nameCounts[agent.name] > 1 && agentTitle(agent, "") ? `${agent.name} — ${agentTitle(agent)}` : agent.name)}</option>`;
    const listHtml = recommended.length
      ? `<optgroup label="Recommended for ${escapeHtml(gameTitle(state.gameSetup?.gameId))}">${recommended.map(optionHtml).join("")}</optgroup>${others.length ? `<optgroup label="All agents">${others.map(optionHtml).join("")}</optgroup>` : ""}`
      : others.map(optionHtml).join("");
    const ordered = [...recommended, ...others];
    const seeding = state.gameSetup && state.gameSetup.seededFor !== state.gameSetup.gameId;
    $("#gameLobby") && $$("#gameLobby select").forEach((select) => {
      const current = select.value;
      select.innerHTML = active.length ? listHtml : `<option value="">No active agents</option>`;
      if (!seeding && current && active.some((agent) => agent.id === current)) select.value = current;
      else if (ordered.length) select.value = ordered[select.id === "gameSetupAgentTwo" && ordered[1] ? 1 : 0].id;
    });
    if (seeding) state.gameSetup.seededFor = state.gameSetup.gameId;
    const one = $("#gameSetupAgentOne"); const two = $("#gameSetupAgentTwo");
    if (one && two && one.value === two.value) { const alt = ordered.find((agent) => agent.id !== one.value); if (alt) two.value = alt.id; }
    const previews = $("#gameSetupPreviews");
    const previewIds = state.gameSetup?.mode === "compete" ? ["gameSetupAgentOne", "gameSetupAgentTwo"] : ["gameSetupPlayAgent"];
    const sides = gameSideLabels(state.gameSetup?.gameId);
    if (previews) previews.innerHTML = previewIds.map((id, index) => { const agent = active.find((item) => item.id === $("#" + id)?.value); return agent ? `<div class="game-lobby-player">${avatarHtml(agent, "game-pick-avatar")}<span>${escapeHtml(state.gameSetup?.mode === "compete" ? `${sides[index]}: ${agent.name}` : `Opponent: ${agent.name}`)}</span></div>` : ""; }).join("");
  }

  function serverMonitorHistory() {
    try { const parsed = JSON.parse(localStorage.getItem("ruxt.serverMonitorHistory") || "[]"); return Array.isArray(parsed) ? parsed : []; } catch (_) { return []; }
  }

  function recordServerMonitorSample(connected, latency) {
    try { const history = [...serverMonitorHistory(), { at: Date.now(), connected: Number(connected || 0), latency: Number(latency || 0) }].slice(-24); localStorage.setItem("ruxt.serverMonitorHistory", JSON.stringify(history)); } catch (_) {}
  }

  function renderServerHealthTimeline() {
    const target = $("#serverHealthTimeline"); if (!target) return;
    const history = serverMonitorHistory();
    if (!history.length) { target.innerHTML = `<span class="server-health-empty">Waiting for the first local check…</span>`; return; }
    const maxLatency = Math.max(1, ...history.map((item) => Number(item.latency || 1)));
    target.innerHTML = history.map((item) => `<span class="server-health-bar ${item.connected ? "up" : "down"}" style="height:${Math.max(12, Math.round((Number(item.latency || 1) / maxLatency) * 100))}%" title="${item.connected} connected · ${item.latency || 0} ms"></span>`).join("");
  }

  function notifyServerStatusChange(connected) {
    try {
      const previous = localStorage.getItem("ruxt.serverMonitorLastConnected");
      const next = String(connected);
      if (previous !== null && previous !== next) {
        const detail = connected ? `${connected} AI Server${connected === 1 ? " is" : "s are"} back online.` : "All AI Servers are offline.";
        toast(detail);
        addActivity(connected ? "AI Servers came online" : "AI Servers went offline", detail, { type: "system" });
      }
      localStorage.setItem("ruxt.serverMonitorLastConnected", next);
    } catch (_) {}
  }

  function renderServerComparison(tools) {
    const one = $("#serverCompareOne"); const two = $("#serverCompareTwo"); const result = $("#serverCompareResult"); if (!one || !two || !result) return;
    const appIds = state.desktopAppIds || [];
    const keyOf = (tool) => tool.id || tool.name;
    const isApp = (tool) => appIds.includes(tool.id);
    const isLocal = (tool) => /ollama|lm ?studio|lmstudio|local/i.test(`${tool.id || ""} ${tool.name || ""}`);
    const labelOf = (tool) => `${tool.name || tool.id}${isApp(tool) ? " (App engine)" : ""}`;
    const options = tools.map((tool) => `<option value="${escapeHtml(keyOf(tool))}">${escapeHtml(labelOf(tool))}</option>`).join("") || `<option value="">No connected servers</option>`;
    // Redrawn on every monitor refresh: keep what the user picked.
    if (one.dataset.options !== options) {
      const keepOne = one.value; const keepTwo = two.value;
      one.innerHTML = options; two.innerHTML = options; one.dataset.options = options;
      if (tools.some((tool) => keyOf(tool) === keepOne)) one.value = keepOne;
      if (tools.some((tool) => keyOf(tool) === keepTwo)) two.value = keepTwo; else if (tools[1]) two.value = keyOf(tools[1]);
    }
    const btn = $("#compareServersBtn"); if (!btn) return;
    btn.onclick = async () => {
      const a = tools.find((tool) => keyOf(tool) === one.value); const b = tools.find((tool) => keyOf(tool) === two.value);
      if (!a || !b || a === b) return toast("Choose two different connected servers.");
      btn.disabled = true; const label = btn.textContent; btn.textContent = "Testing…";
      result.innerHTML = `<span>Testing ${escapeHtml(labelOf(a))} and ${escapeHtml(labelOf(b))} one at a time…</span>`;
      const test = async (tool) => {
        try {
          const response = await fetch("/api/tools/speed-test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: tool.id }) });
          const data = await response.json();
          return response.ok ? data : { ok: false, error: data.error || "Test failed" };
        } catch (error) { return { ok: false, error: error.message || "Test failed" }; }
      };
      const ra = await test(a); const rb = await test(b);
      btn.disabled = false; btn.textContent = label;
      const what = (r) => r.method === "http" ? "answer time" : "engine start-up";
      const line = (tool, r) => `<div class="cmp-row"><b>${escapeHtml(tool.name || tool.id)}</b>${isApp(tool) ? `<em class="cmp-badge">App engine</em>` : ""}`
        + `<span class="cmp-ms">${r.ok ? `${r.ms} ms` : "—"}</span>`
        + `<small>${r.ok ? `${what(r)}${Array.isArray(r.runs) && r.runs.length > 1 ? ` · first run ${r.runs[0]} ms` : ""} · ${isLocal(tool) ? "on this computer" : "cloud"}${r.version ? ` · ${escapeHtml(r.version)}` : ""}` : escapeHtml(r.error || "Test failed")}</small></div>`;
      let verdict;
      if (!ra.ok && !rb.ok) verdict = "Neither server could be tested.";
      else if (!ra.ok || !rb.ok) verdict = `Only ${escapeHtml(labelOf(ra.ok ? a : b))} could be tested.`;
      else if (ra.method !== rb.method) verdict = "These two are measured differently, so the times are not directly comparable.";
      else if (Math.abs(ra.ms - rb.ms) <= Math.max(30, 0.1 * Math.min(ra.ms, rb.ms))) verdict = "About the same speed.";
      else { const fast = ra.ms < rb.ms ? a : b; const ratio = Math.max(ra.ms, rb.ms) / Math.max(1, Math.min(ra.ms, rb.ms)); verdict = `${escapeHtml(labelOf(fast))} is faster${ratio >= 1.5 ? ` (${ratio.toFixed(1)}× quicker)` : ""}.`; }
      result.innerHTML = `<strong>${verdict}</strong>${line(a, ra)}${line(b, rb)}<span class="cmp-note">Each server is timed 3 times on its own and the middle time is shown. Engines are timed starting up, with no prompt sent and no tokens used.</span>`;
    };
  }

  async function renderAiServerMonitor() {
    const grid = $("#serverMonitorGrid"); if (!grid) return;
    const customTools = Array.isArray(state.settings?.tools?.customServers) ? state.settings.tools.customServers.filter((tool) => tool.connected).map((tool) => ({ ...tool, label: "Connected", detail: "Custom AI Server endpoint" })) : [];
    const allTools = [...(Array.isArray(state.toolsSnapshot) ? state.toolsSnapshot : []), ...customTools];
    const tools = allTools.filter((tool) => tool.connected);
    const connected = tools;
    const settingsTools = state.settings?.tools || {};
    const model = settingsTools.chatModel || settingsTools.codingModel || "Provider default";
    let history = [];
    try { const response = await fetch("/api/tasks"); history = await response.json(); } catch (_) {}
    const localCount = tools.filter((tool) => /ollama|lm studio|lmstudio|local/i.test(`${tool.id || ""} ${tool.name || ""}`)).length;
    const localShare = tools.length ? Math.round((localCount / tools.length) * 100) : 0;
    if ($("#serverStatConnected")) $("#serverStatConnected").textContent = String(connected.length);
    if ($("#serverStatSpeed")) $("#serverStatSpeed").textContent = state.toolsLatencyMs ? `${state.toolsLatencyMs} ms` : "—";
    if ($("#serverStatLocal")) $("#serverStatLocal").textContent = `${localShare}%`;
    if ($("#serverStatCloud")) $("#serverStatCloud").textContent = `${100 - localShare}%`;
    if ($("#serverUsageLocal")) $("#serverUsageLocal").style.width = `${localShare}%`;
    if ($("#serverUsageNote")) $("#serverUsageNote").textContent = tools.length ? `${localCount} local · ${Math.max(0, tools.length - localCount)} cloud/server connections detected` : "Connect an AI Server to calculate usage mix";
    notifyServerStatusChange(connected.length);
    const samples = serverMonitorHistory(); const uptime = samples.length ? Math.round((samples.filter((sample) => sample.connected > 0).length / samples.length) * 100) : 0;
    if ($("#serverUptimeRate")) $("#serverUptimeRate").textContent = samples.length ? `${uptime}%` : "—";
    renderServerHealthTimeline();
    const isLiveTask = (task) => {
      const status = String(task.status || "").toLowerCase();
      if (["completed", "failed", "error", "interrupted"].includes(status)) return false;
      const lastSeen = Number(task.updatedAt || task.createdAt || 0);
      const windowMs = status === "running" ? 15 * 60 * 1000 : 3 * 60 * 1000;
      return lastSeen > 0 && Date.now() - lastSeen < windowMs;
    };
    const activeTasks = history.filter(isLiveTask).length;
    if ($("#serverActiveTasks")) $("#serverActiveTasks").textContent = String(activeTasks);
    window.RuxtServerMap?.render($("#serverMap"), {
      checkedAt: state.toolsCheckedAt || 0,
      servers: window.RuxtServerMap.summarise(tools.map((tool) => ({ ...tool, appEngine: (state.desktopAppIds || []).includes(tool.id) })), history, state.agents, isLiveTask, settingsTools.providerEnabled || {}),
      agentCount: state.agents.filter(isActiveColleague).length,
      working: activeTasks,
      others: (state.toolsSnapshot || []).filter((tool) => !tool.connected),
      bridgeDown: Boolean(state.keeperStatus?.keeper && !state.keeperStatus.bridge)
    }, {
      test: async () => { await refreshToolsStatus({ fresh: true }); toast("AI Server connection checked locally."); },
      add: () => { showPage("settings"); showSettingsTab("tools"); }
    });
    const queuedTasks = history.filter((task) => ["queued", "pending"].includes(String(task.status || ""))).length;
    if ($("#serverQueuedTasks")) $("#serverQueuedTasks").textContent = String(queuedTasks);
    const bridgeOnline = Boolean(state.toolsLatencyMs && Array.isArray(state.toolsSnapshot));
    const bridgeBadge = $("#serverBridgeBadge");
    if (bridgeBadge) { bridgeBadge.textContent = bridgeOnline ? "Online" : "Needs attention"; bridgeBadge.className = `monitor-status-badge ${bridgeOnline ? "online" : "attention"}`; }
    const keeper = state.keeperStatus;
    const controlCenterLine = keeper?.keeper
      ? ` RuXt helper (:${state.helperPort || 17432}) reports dashboard ${keeper.dashboard ? "up" : "down"} · bridge ${keeper.bridge ? "up" : "down"}.`
      : ` RuXt helper (:${state.helperPort || 17432}) is not reachable — ${startHint()}.`;
    if ($("#serverBridgeStatus")) $("#serverBridgeStatus").textContent = bridgeOnline ? `Local bridge responding in ${state.toolsLatencyMs} ms · connected servers are being monitored.${controlCenterLine}` : `The local bridge is not responding. Restart it to resume agent work.${controlCenterLine}`;
    if ($("#serverBridgeLatency")) $("#serverBridgeLatency").textContent = bridgeOnline ? `${state.toolsLatencyMs} ms response` : "No response";
    const loadBadge = $("#serverLoadBadge");
    if (loadBadge) { const level = activeTasks > 3 || queuedTasks > 2 ? "busy" : activeTasks ? "working" : "calm"; loadBadge.textContent = level === "busy" ? "Busy" : level === "working" ? "Working" : "Calm"; loadBadge.className = `monitor-status-badge ${level}`; }
    const liveActivity = $("#serverLiveActivity");
    if (liveActivity) {
      const running = history.filter(isLiveTask).slice(0, 6);
      liveActivity.innerHTML = running.length
        ? `<div class="server-live-head"><span class="server-pulse"></span><strong>Live Activity</strong><small>${running.length} agent${running.length === 1 ? "" : "s"} working</small></div>${running.map((task) => { const agent = state.agents.find((item) => item.id === task.agent); return `<div class="server-live-task"><span>${escapeHtml(agent?.name || task.agent || "Agent")}</span><em>${escapeHtml(task.lastStatus || task.status || "Working…")}</em><i class="server-token-stream" aria-hidden="true"></i></div>`; }).join("")}`
        : `<div class="server-live-idle"><span class="server-pulse idle"></span><span>No agents are working right now.</span></div>`;
    }
    if ($("#serverLastChecked")) $("#serverLastChecked").textContent = state.toolsCheckedAt ? `${Math.round((Date.now() - state.toolsCheckedAt) / 1000)} s ago` : "—";
    if ($("#serverPrivacyNote")) $("#serverPrivacyNote").textContent = settingsTools.localOnly ? "Local-only mode is enabled; cloud routing is blocked." : "Monitoring stays local; task content is not sent by the health check.";
    grid.innerHTML = tools.length ? tools.map((tool) => { const local = /ollama|lm studio|lmstudio|local/i.test(`${tool.id || ""} ${tool.name || ""}`); const enabled = settingsTools.providerEnabled?.[tool.id] !== false; const monitorLabel = enabled ? (tool.label || "Connected") : (tool.id === "codex" ? "Connected · AI off" : "Connected · AI off"); const monitorDetail = !enabled && tool.id === "codex" ? "Codex AI routing is off. Another enabled server can plan and execute its own computer-use tasks; Codex runs only when selected or used as a fallback." : (tool.detail || "Ready for assigned agent tasks."); return `<article class="server-monitor-card ready"><div class="server-card-head"><div class="server-status-dot"></div><div><h3>${escapeHtml(tool.name || "AI Server")}</h3><small>${escapeHtml(monitorLabel)} · ${escapeHtml(tool.connectionType || "Detected locally")}</small></div><span class="server-kind">${local ? "LOCAL" : "CLOUD"}</span></div><div class="server-card-details"><div><span>Connection</span><strong>${escapeHtml(tool.connectionType || "Local detection")}</strong></div><div><span>Current model</span><strong>${escapeHtml(tool.model || model)}</strong></div><div><span>Response speed</span><strong>${state.toolsLatencyMs ? `${state.toolsLatencyMs} ms` : "Waiting for check"}</strong></div><div><span>Usage mode</span><strong>${local ? "Private · local" : "Cloud provider"}</strong></div><div><span>Privacy</span><strong>${local || settingsTools.localOnly ? "Stays local" : "Cloud request"}</strong></div></div><p>${escapeHtml(monitorDetail)}</p><button class="outline server-test-btn" type="button" data-test-server="${escapeHtml(tool.id || "")}">Test connection</button></article>`; }).join("") : `<div class="server-monitor-empty">No connected AI Servers right now. Connect one from Settings → AI Servers.</div>`;
    const usageOverride = tools.map((tool, toolIndex) => {
      const matching = [];
      history.forEach((task) => {
        const agent = state.agents.find((item) => item.id === task.agent);
        const assigned = agent?.aiServer || "auto";
        const hasRecordedProviders = Boolean(task.planningProvider || task.executionProvider);
        const planning = String(task.planningProvider || "").toLowerCase() === String(tool.id || "").toLowerCase();
        const execution = String(task.executionProvider || "").toLowerCase() === String(tool.id || "").toLowerCase();
        if (hasRecordedProviders) {
          if (planning || execution) matching.push({ task, planning, execution, tokens: (planning ? Number(task.planningTokenEstimate || 0) : 0) + (execution ? Number(task.executionTokenEstimate || 0) : 0) });
        } else if (assigned === tool.id || (assigned === "auto" && toolIndex === 0)) {
          matching.push({ task, planning: false, execution: true, tokens: Math.ceil((String(task.prompt || "").length + String(task.result || "").length) / 4) });
        }
      });
      const names = [...new Set(matching.map((item) => state.agents.find((agent) => agent.id === item.task.agent)?.name || item.task.agent).filter(Boolean))].slice(0, 3).join(", ");
      const liveCount = matching.filter((item) => isLiveTask(item.task)).length;
      const planningCount = matching.filter((item) => item.planning).length;
      const executionCount = matching.filter((item) => item.execution).length;
      const roleSummary = [planningCount ? `${planningCount} planning` : "", executionCount ? `${executionCount} execution` : ""].filter(Boolean).join(" · ");
      return `<div class="server-usage-row" style="grid-template-columns:1fr 3fr"><strong>${escapeHtml(tool.name || tool.id)}</strong><span>${liveCount ? `${liveCount} active · ` : ""}${matching.length} task${matching.length === 1 ? "" : "s"}${roleSummary ? ` · ${roleSummary}` : ""}${names ? ` · ${escapeHtml(names)}` : ""}</span></div>`;
    }).join("");
    if ($("#serverUsageTable")) $("#serverUsageTable").innerHTML = usageOverride || `<div class="server-health-empty">No connected server usage recorded yet.</div>`;
    renderServerComparison(tools);
    $$("[data-test-server]").forEach((button) => button.addEventListener("click", async () => { button.disabled = true; button.textContent = "Checking…"; await refreshToolsStatus({ fresh: true }); button.disabled = false; button.textContent = "Test connection"; toast("AI Server connection checked locally."); }));
  }

  function gameWinner(board, lines) { for (const [a, b, c] of lines) if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a]; return board.every(Boolean) ? "draw" : null; }
  const ticLines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  function bestTicMove(board, symbol) { const opponent = symbol === "X" ? "O" : "X"; const score = (position, turn) => { const winner = gameWinner(position, ticLines); if (winner === symbol) return 10; if (winner === opponent) return -10; if (winner === "draw") return 0; const values = position.map((cell, index) => cell ? null : index).filter((index) => index != null).map((index) => { const copy = [...position]; copy[index] = turn; return score(copy, turn === symbol ? opponent : symbol); }); return turn === symbol ? Math.max(...values) : Math.min(...values); }; return board.map((cell, index) => cell ? null : index).filter((index) => index != null).sort((a, b) => { const copyA = [...board]; const copyB = [...board]; copyA[a] = symbol; copyB[b] = symbol; return score(copyB, opponent) - score(copyA, opponent); })[0]; }
  function connectWinner(board, symbol) { for (let r = 0; r < 6; r += 1) for (let c = 0; c < 7; c += 1) { const i = r * 7 + c; const lines = []; if (c < 4) lines.push([i,i+1,i+2,i+3]); if (r < 3) lines.push([i,i+7,i+14,i+21]); if (c < 4 && r < 3) lines.push([i,i+8,i+16,i+24]); if (c >= 3 && r < 3) lines.push([i,i+6,i+12,i+18]); if (lines.some((line) => line.every((item) => board[item] === symbol))) return true; } return false; }
  function simulateConnectDrop(board, col, symbol) { const copy = [...board]; for (let row = 5; row >= 0; row -= 1) { const index = row * 7 + col; if (!copy[index]) { copy[index] = symbol; return copy; } } return null; }
  function connectBoardScore(board, symbol) {
    const opponent = symbol === "X" ? "O" : "X"; let score = 0;
    const scoreWindow = (indexes) => { const own = indexes.filter((index) => board[index] === symbol).length; const other = indexes.filter((index) => board[index] === opponent).length; const empty = 4 - own - other; if (own === 4) score += 100000; else if (own === 3 && empty === 1) score += 120; else if (own === 2 && empty === 2) score += 14; if (other === 4) score -= 100000; else if (other === 3 && empty === 1) score -= 150; else if (other === 2 && empty === 2) score -= 16; };
    for (let row = 0; row < 6; row += 1) for (let col = 0; col < 7; col += 1) { const index = row * 7 + col; if (col < 4) scoreWindow([index,index+1,index+2,index+3]); if (row < 3) scoreWindow([index,index+7,index+14,index+21]); if (col < 4 && row < 3) scoreWindow([index,index+8,index+16,index+24]); if (col >= 3 && row < 3) scoreWindow([index,index+6,index+12,index+18]); }
    score += board.filter((piece, index) => index % 7 === 3 && piece === symbol).length * 7;
    return score;
  }
  function bestConnectColumn(board, symbol) {
    const opponent = symbol === "X" ? "O" : "X"; const order = [3,2,4,1,5,0,6]; const columns = order.filter((col) => !board[col]);
    const immediate = columns.find((col) => connectWinner(simulateConnectDrop(board, col, symbol), symbol)); if (immediate != null) return immediate;
    const block = columns.find((col) => connectWinner(simulateConnectDrop(board, col, opponent), opponent)); if (block != null) return block;
    const search = (position, turn, depth, alpha, beta) => { if (connectWinner(position, symbol)) return 100000 + depth; if (connectWinner(position, opponent)) return -100000 - depth; const legal = order.filter((col) => !position[col]); if (!depth || !legal.length) return connectBoardScore(position, symbol); const maximizing = turn === symbol; let value = maximizing ? -Infinity : Infinity; for (const col of legal) { const next = simulateConnectDrop(position, col, turn); const result = search(next, turn === symbol ? opponent : symbol, depth - 1, alpha, beta); if (maximizing) { value = Math.max(value, result); alpha = Math.max(alpha, value); } else { value = Math.min(value, result); beta = Math.min(beta, value); } if (alpha >= beta) break; } return value; };
    return columns.map((col) => ({ col, score: search(simulateConnectDrop(board, col, symbol), opponent, 4, -Infinity, Infinity) })).sort((a, b) => b.score - a.score || order.indexOf(a.col) - order.indexOf(b.col))[0]?.col;
  }
  function chessInitialBoard() { return "rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR".split("").map((piece) => piece === "." ? "" : piece); }
  function chessPieceSide(piece) { return !piece ? null : piece === piece.toUpperCase() ? 0 : 1; }
  function chessMoves(board, from, side) {
    const piece = board[from]; if (!piece || chessPieceSide(piece) !== side) return [];
    const type = piece.toLowerCase(); const row = Math.floor(from / 8); const col = from % 8; const moves = [];
    const add = (r, c) => { if (r < 0 || r > 7 || c < 0 || c > 7) return false; const target = r * 8 + c; if (!board[target]) { moves.push(target); return true; } if (chessPieceSide(board[target]) !== side) moves.push(target); return false; };
    if (type === "p") { const direction = side === 0 ? -1 : 1; const start = side === 0 ? 6 : 1; const one = (row + direction) * 8 + col; if (row + direction >= 0 && row + direction <= 7 && !board[one]) { moves.push(one); const two = (row + direction * 2) * 8 + col; if (row === start && !board[two]) moves.push(two); } [-1, 1].forEach((shift) => { const r = row + direction; const c = col + shift; if (r >= 0 && r <= 7 && c >= 0 && c <= 7) { const target = r * 8 + c; if (board[target] && chessPieceSide(board[target]) !== side) moves.push(target); } }); }
    if (type === "n") [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]].forEach(([dr, dc]) => add(row + dr, col + dc));
    if (type === "k") for (let dr = -1; dr <= 1; dr += 1) for (let dc = -1; dc <= 1; dc += 1) if (dr || dc) add(row + dr, col + dc);
    const rays = type === "b" ? [[-1,-1],[-1,1],[1,-1],[1,1]] : type === "r" ? [[-1,0],[1,0],[0,-1],[0,1]] : type === "q" ? [[-1,-1],[-1,1],[1,-1],[1,1],[-1,0],[1,0],[0,-1],[0,1]] : [];
    rays.forEach(([dr, dc]) => { let r = row + dr; let c = col + dc; while (add(r, c)) { r += dr; c += dc; } });
    return moves;
  }
  function chessIsInCheck(board, side) { const king = board.findIndex((piece) => piece === (side === 0 ? "K" : "k")); if (king < 0) return true; return board.some((piece, from) => { if (chessPieceSide(piece) !== (side === 0 ? 1 : 0)) return false; if (piece.toLowerCase() === "p") { const row = Math.floor(from / 8); const col = from % 8; const direction = chessPieceSide(piece) === 0 ? -1 : 1; return [-1, 1].some((dc) => (row + direction) * 8 + col + dc === king && col + dc >= 0 && col + dc <= 7); } return chessMoves(board, from, chessPieceSide(piece)).includes(king); }); }
  function chessLegalMoves(board, from, side) { return chessMoves(board, from, side).filter((to) => { if (board[to]?.toLowerCase() === "k") return false; const copy = [...board]; copy[to] = copy[from]; copy[from] = ""; const row = Math.floor(to / 8); if (copy[to]?.toLowerCase() === "p" && (row === 0 || row === 7)) copy[to] = side === 0 ? "Q" : "q"; return !chessIsInCheck(copy, side); }); }
  function chessAvailableMoves(board, side) { return board.flatMap((piece, from) => chessPieceSide(piece) === side ? chessLegalMoves(board, from, side).map((to) => ({ from, to })) : []); }
  function chessCastleMoves(session, side) {
    const board = session.board; const rights = session.chessRights || {}; const kingFrom = side === 0 ? 60 : 4; const king = side === 0 ? "K" : "k"; const rook = side === 0 ? "R" : "r";
    if (board[kingFrom] !== king || chessIsInCheck(board, side)) return [];
    const safeTransit = (square) => { const copy = [...board]; copy[square] = copy[kingFrom]; copy[kingFrom] = ""; return !chessIsInCheck(copy, side); };
    const moves = [];
    const kingRight = side === 0 ? "K" : "k"; const queenRight = side === 0 ? "Q" : "q";
    const rookKing = side === 0 ? 63 : 7; const rookQueen = side === 0 ? 56 : 0;
    if (rights[kingRight] && board[rookKing] === rook && !board[kingFrom + 1] && !board[kingFrom + 2] && safeTransit(kingFrom + 1) && safeTransit(kingFrom + 2)) moves.push(kingFrom + 2);
    if (rights[queenRight] && board[rookQueen] === rook && !board[kingFrom - 1] && !board[kingFrom - 2] && !board[kingFrom - 3] && safeTransit(kingFrom - 1) && safeTransit(kingFrom - 2)) moves.push(kingFrom - 2);
    return moves;
  }
  function chessLegalMovesForSession(session, from, side) { const standard = chessLegalMoves(session.board, from, side); const kingFrom = side === 0 ? 60 : 4; return from === kingFrom && session.board[from]?.toLowerCase() === "k" ? [...standard, ...chessCastleMoves(session, side)] : standard; }
  function chessAvailableMovesForSession(session, side) { return session.board.flatMap((piece, from) => chessPieceSide(piece) === side ? chessLegalMovesForSession(session, from, side).map((to) => ({ from, to })) : []); }
  function chessBoardAfterMove(board, move, side) { const copy = [...board]; const piece = copy[move.from]; copy[move.to] = piece; copy[move.from] = ""; if (piece?.toLowerCase() === "k" && Math.abs(move.to - move.from) === 2) { const rookFrom = move.to > move.from ? move.from + 3 : move.from - 4; const rookTo = move.to > move.from ? move.from + 1 : move.from - 1; copy[rookTo] = copy[rookFrom]; copy[rookFrom] = ""; } const row = Math.floor(move.to / 8); if (copy[move.to]?.toLowerCase() === "p" && (row === 0 || row === 7)) copy[move.to] = side === 0 ? "Q" : "q"; return copy; }
  function chessBoardScore(board, side) { const values = { p:100, n:320, b:330, r:500, q:900, k:20000 }; let score = 0; board.forEach((piece, index) => { if (!piece) return; const row = Math.floor(index / 8); const col = index % 8; const center = (3.5 - Math.abs(3.5 - row)) + (3.5 - Math.abs(3.5 - col)); const value = values[piece.toLowerCase()] + (piece.toLowerCase() === "p" ? center * 2 : center * 4); score += chessPieceSide(piece) === side ? value : -value; }); return score; }
  function chooseChessMove(session) {
    const board = session.board; const side = session.turn; const opponent = side === 0 ? 1 : 0; const moves = [...chessAvailableMovesForSession(session, side), ...(session.epMoves || [])]; if (!moves.length) return null;
    // en passant candidates (supplied by the caller) remove the passed pawn from its own square
    const afterRoot = (move) => { if (!move.ep) return chessBoardAfterMove(board, move, side); const copy = [...board]; copy[move.to] = copy[move.from]; copy[move.from] = ""; copy[move.victim] = ""; return copy; };
    const pieceValues = { p:100, n:320, b:330, r:500, q:900, k:20000 };
    const movePriority = (position, move, turn) => { const captured = position[move.to]; const piece = position[move.from]; const next = chessBoardAfterMove(position, move, turn); const givesCheck = chessIsInCheck(next, turn === 0 ? 1 : 0); const promotes = piece?.toLowerCase() === "p" && [0, 7].includes(Math.floor(move.to / 8)); return (captured ? pieceValues[captured.toLowerCase()] : 0) + (givesCheck ? 180 : 0) + (promotes ? 800 : 0); };
    const search = (position, turn, depth, alpha, beta) => { const legal = chessAvailableMoves(position, turn); if (!legal.length) { if (chessIsInCheck(position, turn)) return turn === side ? -100000 - depth : 100000 + depth; return 0; } if (!depth) return chessBoardScore(position, side); const maximizing = turn === side; let value = maximizing ? -Infinity : Infinity; const ordered = [...legal].sort((a, b) => movePriority(position, b, turn) - movePriority(position, a, turn)); for (const move of ordered) { const next = chessBoardAfterMove(position, move, turn); const result = search(next, turn === 0 ? 1 : 0, depth - 1, alpha, beta); if (maximizing) { value = Math.max(value, result); alpha = Math.max(alpha, value); } else { value = Math.min(value, result); beta = Math.min(beta, value); } if (alpha >= beta) break; } return value; };
    return moves.map((move) => { const next = afterRoot(move); const captured = move.ep ? board[move.victim] : board[move.to]; const givesCheck = chessIsInCheck(next, opponent); const replies = chessAvailableMoves(next, opponent); const checkmate = givesCheck && !replies.length; const promotion = board[move.from]?.toLowerCase() === "p" && [0, 7].includes(Math.floor(move.to / 8)); const castles = board[move.from]?.toLowerCase() === "k" && Math.abs(move.to - move.from) === 2; const aggression = checkmate ? 500000 : (captured ? pieceValues[captured.toLowerCase()] * .14 : 0) + (givesCheck ? 42 : 0) + (promotion ? 120 : 0) + (castles ? 30 : 0); return { move, score: search(next, opponent, 2, -Infinity, Infinity) + aggression + Math.random() * .01 }; }).sort((a, b) => b.score - a.score)[0].move;
  }
  function moveChessPiece(session, from, to, promotion = null) { const captured = session.board[to]; const piece = session.board[from]; const rights = session.chessRights ||= { K:true, Q:true, k:true, q:true }; if (piece === "K") { rights.K = false; rights.Q = false; } if (piece === "k") { rights.k = false; rights.q = false; } if (from === 63 || to === 63) rights.K = false; if (from === 56 || to === 56) rights.Q = false; if (from === 7 || to === 7) rights.k = false; if (from === 0 || to === 0) rights.q = false; session.board[to] = piece; session.board[from] = ""; if (piece?.toLowerCase() === "k" && Math.abs(to - from) === 2) { const rookFrom = to > from ? from + 3 : from - 4; const rookTo = to > from ? from + 1 : from - 1; session.board[rookTo] = session.board[rookFrom]; session.board[rookFrom] = ""; } session.selectedSquare = null; const row = Math.floor(to / 8); if (piece?.toLowerCase() === "p" && (row === 0 || row === 7)) { if (session.mode === "play" && session.turn === 0 && !promotion) { session.pendingPromotion = { index: to, side: 0 }; session.locked = true; } else session.board[to] = session.turn === 0 ? (promotion || "Q") : (promotion || "Q").toLowerCase(); } }
  function checkersInitialBoard() { return Array.from({ length: 64 }, (_, index) => { const row = Math.floor(index / 8); const dark = (row + index % 8) % 2 === 1; return dark && row < 3 ? "b" : dark && row > 4 ? "r" : ""; }); }
  function checkersSide(piece) { return !piece ? null : piece.toLowerCase() === "r" ? 0 : 1; }
  function checkersMoves(board, from, side) { const piece = board[from]; if (!piece || checkersSide(piece) !== side) return []; const row = Math.floor(from / 8); const col = from % 8; const isKing = piece === piece.toUpperCase(); const directions = isKing ? [-1, 1] : [side === 0 ? -1 : 1]; const moves = []; directions.forEach((dr) => [-1, 1].forEach((dc) => { const r = row + dr; const c = col + dc; if (r < 0 || r > 7 || c < 0 || c > 7) return; const target = r * 8 + c; if (!board[target]) moves.push({ from, to: target, capture: null }); else if (checkersSide(board[target]) !== side) { const jumpR = row + dr * 2; const jumpC = col + dc * 2; if (jumpR >= 0 && jumpR <= 7 && jumpC >= 0 && jumpC <= 7) { const jump = jumpR * 8 + jumpC; if (!board[jump]) moves.push({ from, to: jump, capture: target }); } } })); return moves; }
  function checkersAvailableMoves(board, side) { const all = board.flatMap((piece, from) => checkersSide(piece) === side ? checkersMoves(board, from, side) : []); const captures = all.filter((move) => move.capture != null); return captures.length ? captures : all; }
  function checkersBoardAfterMove(board, move) { const next = [...board]; const piece = next[move.from]; next[move.from] = ""; if (move.capture != null) next[move.capture] = ""; next[move.to] = piece; const row = Math.floor(move.to / 8); if ((piece === "r" && row === 0) || (piece === "b" && row === 7)) next[move.to] = piece.toUpperCase(); return next; }
  function checkersBoardScore(board, side) { const values = { r: 100, b: 100 }; let score = 0; board.forEach((piece, index) => { if (!piece) return; const owner = checkersSide(piece); const king = piece === piece.toUpperCase(); const row = Math.floor(index / 8); const col = index % 8; const advance = owner === 0 ? 7 - row : row; const centrality = 3.5 - Math.abs(3.5 - col); const value = (king ? 185 : values[piece.toLowerCase()]) + advance * (king ? 1.2 : 4.2) + centrality * 2; score += owner === side ? value : -value; }); return score; }
  function chooseCheckerMove(board, side, onlyFrom = null) {
    const rootSide = side;
    const legal = checkersAvailableMoves(board, side).filter((move) => onlyFrom == null || move.from === onlyFrom);
    if (!legal.length) return null;
    const order = (position, move) => { const piece = position[move.from]; const row = Math.floor(move.to / 8); const promotes = (piece === "r" && row === 0) || (piece === "b" && row === 7); return (move.capture != null ? 1000 : 0) + (promotes ? 240 : 0) + (piece === piece.toUpperCase() ? 35 : 0); };
    const search = (position, turn, depth, alpha, beta, forcedFrom = null) => {
      const allMoves = checkersAvailableMoves(position, turn);
      const moves = forcedFrom == null ? allMoves : allMoves.filter((candidate) => candidate.from === forcedFrom);
      if (!moves.length) return forcedFrom != null ? checkersBoardScore(position, rootSide) : (turn === rootSide ? -100000 - depth : 100000 + depth);
      if (!depth) return checkersBoardScore(position, rootSide);
      const maximizing = turn === rootSide;
      let best = maximizing ? -Infinity : Infinity;
      for (const move of [...moves].sort((a, b) => order(position, b) - order(position, a))) {
        const next = checkersBoardAfterMove(position, move);
        const continuation = move.capture != null ? checkersMoves(next, move.to, turn).filter((candidate) => candidate.capture != null) : [];
        const result = continuation.length ? search(next, turn, depth - 1, alpha, beta, move.to) : search(next, turn === 0 ? 1 : 0, depth - 1, alpha, beta);
        if (maximizing) { best = Math.max(best, result); alpha = Math.max(alpha, best); } else { best = Math.min(best, result); beta = Math.min(beta, best); }
        if (alpha >= beta) break;
      }
      return best;
    };
    return legal.map((move) => { const next = checkersBoardAfterMove(board, move); const opponent = side === 0 ? 1 : 0; const captured = move.capture != null ? board[move.capture] : ""; const promotion = next[move.to] === next[move.to].toUpperCase() && board[move.from] !== board[move.from].toUpperCase(); const followUps = move.capture != null ? checkersMoves(next, move.to, side).filter((candidate) => candidate.capture != null).length : 0; const tactical = (captured ? (captured === captured.toUpperCase() ? 180 : 100) : 0) + (promotion ? 220 : 0) + followUps * 70; const future = followUps && !promotion ? search(next, side, 4, -Infinity, Infinity, move.to) : search(next, opponent, 4, -Infinity, Infinity); return { move, score: future + tactical + Math.random() * .02 }; }).sort((a, b) => b.score - a.score)[0]?.move || null;
  }
  function moveChecker(session, move) { const piece = session.board[move.from]; session.board = checkersBoardAfterMove(session.board, move); const promoted = session.board[move.to] === session.board[move.to].toUpperCase() && piece !== session.board[move.to]; session.lastCheckersMove = { from: move.from, to: move.to, capture: move.capture, promoted }; const moreCaptures = move.capture != null && !promoted ? checkersMoves(session.board, move.to, session.turn).filter((next) => next.capture != null) : []; session.keepTurn = moreCaptures.length > 0; session.selectedSquare = session.keepTurn ? move.to : null; const opponent = session.turn === 0 ? 1 : 0; if (!session.board.some((item) => checkersSide(item) === opponent) || !checkersAvailableMoves(session.board, opponent).length) { session.winner = session.turn === 0 ? "X" : "O"; session.keepTurn = false; } }
  function wordDuelShuffle(items) { const result = [...items]; for (let index = result.length - 1; index > 0; index -= 1) { const swap = Math.floor(Math.random() * (index + 1)); [result[index], result[swap]] = [result[swap], result[index]]; } return result; }
  function wordDuelBoard() {
    const pools = [
      { name: "Product Lab", cards: [{ word:"prototype", category:"Build", score:8, clue:"An early version made to test an idea" }, { word:"iterate", category:"Build", score:6, clue:"Improve through repeated cycles" }, { word:"deploy", category:"Build", score:9, clue:"Release a solution for real use" }, { word:"insight", category:"Discover", score:7, clue:"A useful understanding found from evidence" }, { word:"signal", category:"Discover", score:6, clue:"A clue that points toward a pattern" }, { word:"validate", category:"Discover", score:9, clue:"Check whether an idea works as intended" }, { word:"roadmap", category:"Strategy", score:8, clue:"A sequenced plan for future work" }, { word:"priority", category:"Strategy", score:6, clue:"The importance assigned to a task" }, { word:"milestone", category:"Strategy", score:7, clue:"A meaningful checkpoint in a plan" }, { word:"feedback", category:"People", score:7, clue:"Information that helps improve a result" }, { word:"handoff", category:"People", score:6, clue:"A clear transfer of work to someone else" }, { word:"trust", category:"People", score:8, clue:"Confidence built by reliable actions" }] },
      { name: "Travel Atlas", cards: [{ word:"passport", category:"Journey", score:8, clue:"A document that lets a traveler cross borders" }, { word:"layover", category:"Journey", score:6, clue:"A pause between two flights" }, { word:"itinerary", category:"Journey", score:9, clue:"A plan for a trip" }, { word:"monsoon", category:"Nature", score:8, clue:"A seasonal wind pattern bringing heavy rain" }, { word:"glacier", category:"Nature", score:7, clue:"A slow-moving river of ice" }, { word:"coastline", category:"Nature", score:6, clue:"The edge where land meets the sea" }, { word:"compass", category:"Strategy", score:7, clue:"A tool used to find direction" }, { word:"detour", category:"Strategy", score:6, clue:"A different route around an obstacle" }, { word:"landmark", category:"Strategy", score:8, clue:"A place that helps identify a location" }, { word:"souvenir", category:"People", score:6, clue:"A small reminder brought home from a trip" }, { word:"hostel", category:"People", score:7, clue:"A shared, budget-friendly place to stay" }, { word:"welcome", category:"People", score:8, clue:"A friendly greeting to a visitor" }] },
      { name: "Studio Night", cards: [{ word:"premiere", category:"Stage", score:9, clue:"The first public showing of a work" }, { word:"montage", category:"Stage", score:7, clue:"A sequence edited to show time or ideas" }, { word:"rehearsal", category:"Stage", score:6, clue:"Practice before a performance" }, { word:"lighting", category:"Craft", score:7, clue:"The design of illumination for a scene" }, { word:"texture", category:"Craft", score:6, clue:"The visible or tactile surface quality" }, { word:"palette", category:"Craft", score:8, clue:"A selected range of colors" }, { word:"director", category:"Vision", score:8, clue:"The person guiding a production" }, { word:"contrast", category:"Vision", score:7, clue:"A strong difference between two elements" }, { word:"framing", category:"Vision", score:9, clue:"Choosing what the audience sees" }, { word:"audience", category:"People", score:7, clue:"The people experiencing a performance" }, { word:"curtain", category:"People", score:6, clue:"What opens or closes a stage" }, { word:"encore", category:"People", score:8, clue:"A return performance after applause" }] },
      { name: "Science Desk", cards: [{ word:"orbit", category:"Space", score:8, clue:"The curved path of one object around another" }, { word:"comet", category:"Space", score:7, clue:"An icy body that grows a tail near a star" }, { word:"eclipse", category:"Space", score:9, clue:"When one body blocks light from another" }, { word:"enzyme", category:"Life", score:8, clue:"A protein that speeds up a chemical reaction" }, { word:"habitat", category:"Life", score:6, clue:"The natural home of an organism" }, { word:"mutualism", category:"Life", score:9, clue:"A relationship where both organisms benefit" }, { word:"theorem", category:"Reason", score:8, clue:"A claim proved through logical steps" }, { word:"variable", category:"Reason", score:6, clue:"A quantity that can change" }, { word:"evidence", category:"Reason", score:7, clue:"Information supporting a conclusion" }, { word:"curiosity", category:"People", score:7, clue:"The urge to learn or investigate" }, { word:"mentor", category:"People", score:6, clue:"Someone who guides another person" }, { word:"wonder", category:"People", score:8, clue:"A feeling of surprised admiration" }] }
    ];
    const theme = pick(pools); const byCategory = {}; theme.cards.forEach((card) => { (byCategory[card.category] ||= []).push(card); });
    const board = wordDuelShuffle(Object.values(byCategory).flatMap((cards) => wordDuelShuffle(cards).slice(0, 3))).map((item) => ({ ...item, owner: null, bonus: item.score >= 9 ? "high-value" : "" }));
    board.theme = theme.name; return board;
  }
  function wordDuelValue(session, item, owner) { const owned = session.board.filter((entry) => entry.owner === owner); const categoryCount = owned.filter((entry) => entry.category === item.category).length; const categoryKinds = new Set(owned.map((entry) => entry.category)).size; const completesCategory = categoryCount >= 2; const varietyBonus = categoryCount === 0 && categoryKinds >= 2 ? 1 : 0; const highValueBonus = item.bonus === "high-value" && completesCategory ? 2 : 0; return item.score + (categoryCount ? 3 : 0) + (completesCategory ? 3 : 0) + varietyBonus + highValueBonus; }
  function logicGridBoard() { const board = ["◆","●","▲","■","✦","✚","⬟","☀","◆","●","▲","■","✦","✚","⬟","☀"]; for (let index = board.length - 1; index > 0; index -= 1) { const swap = Math.floor(Math.random() * (index + 1)); [board[index], board[swap]] = [board[swap], board[index]]; } return board; }
  function finishScoreGame(session) { if (session.scores[0] === session.scores[1]) session.winner = "draw"; else session.winner = session.scores[0] > session.scores[1] ? "X" : "O"; }
  function gameTitle(gameId) { return ({ chess: "Chess", "tic-tac-toe": "Tic-Tac-Toe", "connect-four": "Connect Four", checkers: "Checkers", "word-duel": "Word Strategy Duel", "logic-grid": "Logic Grid" })[gameId] || "Game"; }
  function openGameSetup(gameId) {
    if (!["chess", "tic-tac-toe", "connect-four", "checkers", "word-duel", "logic-grid"].includes(gameId)) { toast("This game is coming soon."); return; }
    state.gameSetup = { gameId, mode: null }; state.gameSession = null;
    $("#gameArena").hidden = false; $("#gameLobby").hidden = false; $("#gameBoard").innerHTML = ""; $("#gamePlayers").innerHTML = ""; $("#gameFireworks").innerHTML = ""; $("#gameCelebration").hidden = true; $("#gamePromotion").hidden = true;
    $("#gameModeChooser").hidden = false; $("#gamePlayerSetup").hidden = true;
    $("#gameArenaTitle").textContent = gameTitle(gameId);
    $("#gameArenaEyebrow").textContent = "GAME SETUP";
    $("#gameArenaStatus").textContent = "Choose how you want to play.";
    $("#gameArena")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function chooseGameMode(mode) {
    if (!state.gameSetup || !["play", "compete"].includes(mode)) return;
    state.gameSetup.mode = mode; $("#gameModeChooser").hidden = true; $("#gamePlayerSetup").hidden = false;
    $("#gamePlayerSetup").dataset.mode = mode;
    $$('[data-game-player-group]').forEach((field) => { field.hidden = field.dataset.gamePlayerGroup !== mode; });
    $("#gamePlayerSetupLabel").textContent = mode === "play" ? "CHOOSE YOUR OPPONENT" : "CHOOSE TWO AGENTS";
    $("#startSelectedGameBtn").textContent = mode === "play" ? "Play with selected agent" : "Start agent competition";
    $("#gameArenaEyebrow").textContent = mode === "play" ? "YOU VS AGENT" : "AGENT COMPETITION";
    $("#gameArenaStatus").textContent = mode === "play" ? "Select one agent to play against." : "Select two different agents to compete.";
    renderGameAgentSelectors();
  }
  function startGame(gameId, mode) {
    if (!["chess", "tic-tac-toe", "connect-four", "checkers", "word-duel", "logic-grid"].includes(gameId)) { toast("This game is coming soon."); return; }
    if (state.gameSetup) state.gameSetup.mode = mode;
    const active = gameAgentPool(gameId).all;
    if (mode === "play" && active.length < 1) { toast("Add at least one active agent to play."); return; }
    if (mode === "compete" && active.length < 2) { toast("Add at least two active agents for a competition."); return; }
    const selectedPlay = active.find((agent) => agent.id === $("#gameSetupPlayAgent")?.value) || active[0];
    const selectedOne = active.find((agent) => agent.id === $("#gameSetupAgentOne")?.value) || active[0];
    const selectedTwo = active.find((agent) => agent.id === $("#gameSetupAgentTwo")?.value) || active.find((agent) => agent.id !== selectedOne.id) || active[1];
    if (mode === "compete" && selectedOne.id === selectedTwo.id) { toast("Choose two different agents for the competition."); return; }
    const players = mode === "play" ? [{ id: "human", name: "You", avatar: (ownerFirstName()[0] || "Y").toUpperCase() }, selectedPlay] : [selectedOne, selectedTwo];
    const board = gameId === "chess" ? chessInitialBoard() : gameId === "checkers" ? checkersInitialBoard() : gameId === "word-duel" ? wordDuelBoard() : gameId === "logic-grid" ? logicGridBoard() : gameId === "tic-tac-toe" ? Array(9).fill("") : Array(42).fill("");
    state.gameSession = { gameId, mode, players, turn: 0, board, wordTheme: gameId === "word-duel" ? (board.theme || "Random board") : null, wordStreak: [0, 0], winner: null, selectedSquare: null, scores: [0, 0], matched: [], revealed: [], locked: false, logicMemory: [{}, {}], moveCount: 0, keepTurn: false, eventId: crypto.randomUUID(), chessRights: { K:true, Q:true, k:true, q:true } };
    $("#gameLobby").hidden = true; $("#gameCelebration").hidden = true; renderGameBoard();
  }
  function renderGameBoard() {
    const session = state.gameSession; const board = $("#gameBoard"); if (!session || !board) return;
    if (session.gameId === "chess" && !session.winner && !session.pendingPromotion && !chessAvailableMovesForSession(session, session.turn).length) session.winner = chessIsInCheck(session.board, session.turn) ? (session.turn === 0 ? "O" : "X") : "draw";
    $("#gameArenaTitle").textContent = gameTitle(session.gameId);
    $("#gameArenaEyebrow").textContent = session.mode === "play" ? "YOU VS AGENT" : "AGENT COMPETITION";
    const current = session.players[session.turn];
    const turnLabel = session.mode === "play" ? (session.turn === 0 ? "Your move" : `${current.name} is thinking…`) : `${current.name}'s turn`;
    const winningPlayer = session.winner && session.winner !== "draw" ? session.players[session.winner === "X" ? 0 : 1] : null;
    $("#gameArenaStatus").textContent = session.winner ? (session.winner === "draw" ? "Draw game." : (winningPlayer?.id === "human" ? "You win!" : `${winningPlayer?.name || "Player"} wins!`)) : turnLabel;
    const players = $("#gamePlayers");
    const playerLabel = (index) => session.gameId === "chess" ? (index === 0 ? "White pieces" : "Black pieces") : session.gameId === "checkers" ? (index === 0 ? "Red pieces" : "Black pieces") : ["word-duel", "logic-grid"].includes(session.gameId) ? `${session.scores[index]} points` : (index === 0 ? "X / first player" : "O / second player");
    if (players) players.innerHTML = session.players.map((player, index) => `<div class="game-player ${index === session.turn && !session.winner ? "active" : ""}">${avatarHtml(player, "game-player-avatar")}<div><strong>${escapeHtml(player.name)}</strong><small>${playerLabel(index)}</small></div></div>`).join("");
    const humanCanMove = session.mode === "play" && session.turn === 0 && !session.locked && !session.winner;
    if (session.gameId === "chess") { const symbols = { K:"♔",Q:"♕",R:"♖",B:"♗",N:"♘",P:"♙",k:"♚",q:"♛",r:"♜",b:"♝",n:"♞",p:"♟" }; const legal = session.selectedSquare == null ? [] : chessLegalMovesForSession(session, session.selectedSquare, session.turn); board.innerHTML = `<div class="chess-board">${session.board.map((piece, index) => `<button type="button" class="chess-square ${(Math.floor(index / 8) + index % 8) % 2 ? "dark" : "light"} ${session.selectedSquare === index ? "selected" : ""} ${legal.includes(index) ? "legal" : ""}" data-chess-cell="${index}" ${!humanCanMove ? "disabled" : ""}><span class="chess-piece ${chessPieceSide(piece) === 0 ? "white" : "black"}">${symbols[piece] || ""}</span></button>`).join("")}</div>`; }
    else if (session.gameId === "checkers") { const legalMoves = session.selectedSquare == null ? [] : checkersAvailableMoves(session.board, session.turn).filter((move) => move.from === session.selectedSquare); const legal = legalMoves.map((move) => move.to); board.innerHTML = `<div class="checkers-board">${session.board.map((piece, index) => { const isKing = piece && piece === piece.toUpperCase(); const label = piece ? `${checkersSide(piece) === 0 ? "Red" : "Black"}${isKing ? " king" : " piece"}` : "Empty square"; return `<button type="button" aria-label="${label}" class="checker-square ${(Math.floor(index / 8) + index % 8) % 2 ? "dark" : "light"} ${session.selectedSquare === index ? "selected" : ""} ${legal.includes(index) ? "legal" : ""}" data-checker-cell="${index}" ${!humanCanMove ? "disabled" : ""}>${piece ? `<span class="checker-piece ${checkersSide(piece) === 0 ? "red" : "black"} ${isKing ? "king" : ""}" title="${isKing ? "King — moves and captures in both directions" : "Piece"}">${isKing ? "★" : ""}</span>` : ""}</button>`; }).join("")}</div>${session.lastCheckersMove?.promoted && !session.winner ? `<p class="game-inline-note">♛ Promoted to king — this piece can now move and capture both directions.</p>` : ""}`; }
    else if (session.gameId === "word-duel") board.innerHTML = `<div class="word-duel-intro"><strong>${escapeHtml(session.wordTheme || "Random board")}</strong><span>Claim a word, build category combos, deny valuable plays, and create a comeback. High-value words are marked ◆.</span><small>Streaks: ${session.wordStreak?.[0] || 0} / ${session.wordStreak?.[1] || 0}</small></div><div class="word-duel-board">${session.board.map((item, index) => `<button type="button" title="${escapeHtml(item.clue)}" class="word-tile ${item.owner != null ? `claimed owner-${item.owner}` : ""} ${item.bonus === "high-value" ? "high-value" : ""}" data-word-cell="${index}" ${item.owner != null || !humanCanMove ? "disabled" : ""}><strong>${escapeHtml(item.word)}</strong><small>${escapeHtml(item.category)}${item.bonus === "high-value" ? " · ◆ high value" : ""}</small><span>${item.score} base · ${escapeHtml(item.clue)}</span></button>`).join("")}</div>`;
    else if (session.gameId === "logic-grid") board.innerHTML = `<div class="logic-grid-board">${session.board.map((symbol, index) => { const visible = session.matched.includes(index) || session.revealed.includes(index); return `<button type="button" class="logic-tile ${visible ? "revealed" : ""} ${session.matched.includes(index) ? "matched" : ""}" data-logic-cell="${index}" ${session.matched.includes(index) || !humanCanMove ? "disabled" : ""}><span>${visible ? symbol : "?"}</span></button>`; }).join("")}</div>`;
    else if (session.gameId === "tic-tac-toe") board.innerHTML = `<div class="ttt-board">${session.board.map((cell, index) => `<button type="button" class="game-cell" data-game-cell="${index}" ${cell || !humanCanMove ? "disabled" : ""}>${cell}</button>`).join("")}</div>`;
    else board.innerHTML = `<div class="connect-board">${Array.from({ length: 7 }, (_, col) => `<button type="button" class="connect-column" data-connect-column="${col}" ${!humanCanMove || session.board[col] ? "disabled" : ""}>↓</button>`).join("")}<div class="connect-grid">${session.board.map((cell, index) => `<span class="connect-disc ${cell || "empty"}" data-connect-index="${index}"></span>`).join("")}</div></div>`;
    if ($("#gamePromotion")) $("#gamePromotion").hidden = !session.pendingPromotion;
    if (session.winner) showGameCelebration(session);
    if (!session.locked && !session.agentTimer && (!session.winner && session.mode === "compete" || (!session.winner && session.mode === "play" && session.turn === 1))) {
      const delay = state.settings?.workspace?.reduceMotion ? 350 : 1400;
      const scheduledSession = session;
      session.agentTimer = setTimeout(() => { scheduledSession.agentTimer = null; if (state.gameSession === scheduledSession) agentGameMove(); }, delay);
    }
  }
  function resolveLogicPair(session, first, second) {
    session.revealed = [first, second]; session.locked = true; renderGameBoard();
    setTimeout(() => {
      if (!state.gameSession || state.gameSession !== session) return;
      // Each player remembers only cards they personally revealed. Sharing both
      // cards with every player made the agent effectively omniscient and made
      // the game unfair, especially after the first few turns.
      const memory = session.logicMemory[session.turn] ||= {};
      [first, second].forEach((index) => { const symbol = session.board[index]; memory[symbol] = [...new Set([...(memory[symbol] || []), index])]; });
      if (session.board[first] === session.board[second]) { session.matched.push(first, second); session.scores[session.turn] += 1; }
      session.revealed = []; session.locked = false; if (session.matched.length === session.board.length) finishScoreGame(session); else session.turn = session.turn === 0 ? 1 : 0; completionSound(); renderGameBoard();
    }, 650);
  }
  function agentGameMove() {
    const session = state.gameSession; if (!session || session.winner === "draw" || session.winner) return;
    if (session.gameId === "chess") { const move = chooseChessMove(session); if (!move) session.winner = chessIsInCheck(session.board, session.turn) ? (session.turn === 0 ? "O" : "X") : "draw"; else moveChessPiece(session, move.from, move.to); }
    else if (session.gameId === "checkers") { const move = chooseCheckerMove(session.board, session.turn, session.keepTurn ? session.selectedSquare : null); if (!move) session.winner = session.turn === 0 ? "O" : "X"; else moveChecker(session, move); }
    else if (session.gameId === "word-duel") { const choices = session.board.map((item, index) => item.owner == null ? { ...item, index, value: wordDuelValue(session, item, session.turn), deny: item.owner == null ? item.score + (item.bonus === "high-value" ? 2 : 0) : 0 } : null).filter(Boolean).sort((a, b) => ((b.value + b.deny * .35) - (a.value + a.deny * .35)) || (b.score - a.score)); if (choices.length) { const choice = choices[0]; session.board[choice.index].owner = session.turn; session.wordStreak[session.turn] = (session.wordStreak[session.turn] || 0) + 1; session.scores[session.turn] += choice.value + Math.min(2, Math.floor(session.wordStreak[session.turn] / 3)); } if (session.board.every((item) => item.owner != null)) finishScoreGame(session); }
    else if (session.gameId === "logic-grid") { const choices = session.board.map((_, index) => !session.matched.includes(index) ? index : -1).filter((index) => index >= 0); if (choices.length >= 2) { const memory = session.logicMemory[session.turn] || {}; const knownPair = Object.values(memory).map((indexes) => indexes.filter((index) => choices.includes(index))).find((indexes) => indexes.length >= 2); let first; let second; if (knownPair) [first, second] = knownPair; else { const seen = new Set(Object.values(memory).flat()); const unknown = choices.filter((index) => !seen.has(index)); first = unknown[Math.floor(Math.random() * unknown.length)] ?? choices[Math.floor(Math.random() * choices.length)]; const rememberedMatch = (memory[session.board[first]] || []).find((index) => index !== first && choices.includes(index)); const remainingUnknown = unknown.filter((index) => index !== first); second = rememberedMatch ?? remainingUnknown[Math.floor(Math.random() * remainingUnknown.length)] ?? choices.find((index) => index !== first); } resolveLogicPair(session, first, second); return; } finishScoreGame(session); }
    else if (session.gameId === "tic-tac-toe") { const symbol = session.turn === 0 ? "X" : "O"; const move = bestTicMove(session.board, symbol); if (move != null) session.board[move] = symbol; session.winner = gameWinner(session.board, ticLines); }
    else { const col = bestConnectColumn(session.board, session.turn === 0 ? "X" : "O"); if (col != null) dropConnectPiece(col); }
    session.moveCount += 1; if (!session.winner && ((session.gameId === "chess" && session.moveCount >= 160) || (session.gameId === "checkers" && session.moveCount >= 120))) session.winner = "draw"; completionSound(); if (!session.winner && !session.keepTurn) session.turn = session.turn === 0 ? 1 : 0; renderGameBoard();
  }
  function showGameCelebration(session) {
    const panel = $("#gameCelebration"); if (session.celebrated) return;
    session.celebrated = true; if (panel) panel.hidden = false;
    const fireworks = $("#gameFireworks");
    if (fireworks && panel) {
      const colors = ["#ffd166", "#ff6b6b", "#5eead4", "#8b5cf6", "#60a5fa", "#f9a8d4"];
      fireworks.innerHTML = Array.from({ length: 18 }, (_, index) => `<i class="game-confetti" style="--confetti-x:${6 + ((index * 17) % 88)}%;--confetti-delay:${(index % 6) * .07}s;--confetti-spin:${index % 2 ? 420 : -420}deg;--confetti-color:${colors[index % colors.length]}"></i>`).join("");
    }
    const title = $("#gameCelebrationTitle"); const text = $("#gameCelebrationText");
    if (!title || !text) { /* redesigned Games UI shows its own result screen */ }
    else if (session.winner === "draw") { title.textContent = "A close game!"; text.textContent = "It ended in a draw."; }
    else { const winner = session.players[session.winner === "X" ? 0 : 1]; title.textContent = winner.id === "human" ? "You win!" : `${winner.name} wins!`; text.textContent = "Excellent play — the arena is celebrating."; }
    const winner = session.winner === "draw" ? null : session.players[session.winner === "X" ? 0 : 1];
    const narrator = winner?.id === "human" ? session.players.find((player) => player.id !== "human") : winner;
    if (narrator) {
      const opponent = session.players.find((player) => player.id !== winner?.id) || session.players.find((player) => player.id !== narrator.id) || { name: "a rival" };
      const userLabel = ownerFirstName();
      const opening = session.winner === "draw"
        ? pickFresh(narrator, [
          `We reached a draw in ${gameTitle(session.gameId)}. Neither side found a clean finish, so both explanations are still being prepared.`,
          `I’m calling ${gameTitle(session.gameId)} a draw. The board refused to choose a side and, honestly, had a point.`,
          `${gameTitle(session.gameId)} ended level. I have a few theories, but none of them beat a rematch.`
        ])
        : winner.id === narrator.id
          ? pickFresh(narrator, [
            `I won ${gameTitle(session.gameId)} against ${winner.id === "human" ? userLabel : opponent.name}. The board gave me the result; I’m still deciding whether to be gracious about it.`,
            `I took ${gameTitle(session.gameId)} from ${winner.id === "human" ? userLabel : opponent.name}. Clean result, questionable celebration technique.`,
            `${gameTitle(session.gameId)} went my way against ${winner.id === "human" ? userLabel : opponent.name}. I’ll call it skill and let the rematch challenge that theory.`
          ])
          : pickFresh(narrator, [
            `${userLabel} won ${gameTitle(session.gameId)} against me. I have reviewed the evidence and would like to request a rematch with better lighting.`,
            `${userLabel} got the better of me in ${gameTitle(session.gameId)}. I’m keeping the useful lesson and quietly disputing the rest.`,
            `I lost ${gameTitle(session.gameId)} to ${userLabel}. The result stands; my objection is being filed in the rematch folder.`
          ]);
      createFunEventThread({ type: "workspace-event", narrator, peer: session.players.find((player) => player.id !== narrator.id) || null, subject: `${gameTitle(session.gameId)} result`, eventId: `game:${session.eventId || session.gameId}`, opening, question: `What should I change before the next match?`, titleHint: `${gameTitle(session.gameId)} ${winner?.name || "draw"}` }).catch(() => {});
    }
    if (!session.quiet) completionSound();
  }
  function dropConnectPiece(col) { const session = state.gameSession; if (!session || col < 0 || col > 6 || session.board[col]) return false; for (let row = 5; row >= 0; row -= 1) { const index = row * 7 + col; if (!session.board[index]) { session.board[index] = session.turn === 0 ? "X" : "O"; session.winner = connectWinner(session.board, "X") ? "X" : connectWinner(session.board, "O") ? "O" : session.board.every(Boolean) ? "draw" : null; return true; } } return false; }

  async function pollTask(id) {
    for (let attempt = 0; attempt < 180; attempt += 1) {
      await pause(1000);
      const tasks = await (await fetch(`/api/tasks?id=${encodeURIComponent(id)}`)).json();
      const task = tasks.find((item) => item.id === id);
      if (task?.done || task?.status === "failed" || task?.status === "error") return task;
    }
    return { status: "failed", result: "Timed out waiting for this agent." };
  }

  async function runDualComparison(event) {
    event.preventDefault();
    const one = $("#dualAgentOne")?.value; const two = $("#dualAgentTwo")?.value; const supervisor = $("#dualSupervisor")?.value; const prompt = $("#dualTaskPrompt")?.value.trim();
    const firstAgent = agentById(one); const secondAgent = agentById(two); const supervisorAgent = agentById(supervisor);
    if (!one || !two || one === two || !supervisor || !prompt) { toast("Choose two different agents, a supervisor, and a task."); return; }
    if (!isSupervisorAgent(supervisorAgent)) { toast("Choose an active supervisor agent to rate the match."); return; }
    const status = $("#dualRunStatus"); const runButton = $("#runAgentVsAgentBtn"); if (runButton) runButton.disabled = true; if (status) status.textContent = "Both agents are working independently on the same prompt…";
    const results = $("#dualRunResults"); if (results) results.innerHTML = `<div class="versus-progress settings-card"><p class="eyebrow">MATCH IN PROGRESS</p><h2>${escapeHtml(firstAgent?.name || "Agent A")} <em>vs</em> ${escapeHtml(secondAgent?.name || "Agent B")}</h2><p>Neither agent can see the other result. The supervisor will begin automatically when both finish.</p></div>`;
    try {
      const competitors = [firstAgent, secondAgent];
      const requests = await Promise.all(competitors.map(async (agent) => { const response = await fetch("/api/tasks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, agent: agent.cloneOf || agent.id, ...agentTaskRouting(agent), mode: "run" }) }); const payload = await response.json(); if (!response.ok || !payload.id) throw new Error(payload.error || `Could not start ${agent.name}.`); return payload; }));
      const completed = await Promise.all(requests.map((task) => pollTask(task.id)));
      const resultCards = (ratingA = null, ratingB = null) => completed.map((task, index) => { const rating = index === 0 ? ratingA : ratingB; return `<article class="dual-result-card"><div class="versus-result-head"><span>RESULT ${index === 0 ? "A" : "B"}</span><h3>${escapeHtml(competitors[index]?.name || "Agent")}</h3></div><p>${escapeHtml(task.result || "No result returned.")}</p><div class="result-rating-below"><span>Supervisor rating</span><strong>${rating == null ? "Pending" : `${rating}/100`}</strong></div></article>`; }).join("");
      if (status) status.textContent = `${supervisorAgent.name} is automatically rating both results…`;
      if (results) results.innerHTML = `<div class="settings-card"><p class="eyebrow">AGENT RESULTS</p><h2>Work completed · supervisor is rating</h2><div class="dual-result-grid">${resultCards()}</div><div class="versus-review-loading">${escapeHtml(supervisorAgent.name)} is checking task completion, accuracy, quality, and safety…</div></div>`;
      const scores = [];
      const notes = [];
      for (const [index, agent] of competitors.entries()) {
        let task = completed[index];
        let review;
        for (let attempt = 0; attempt < 2; attempt++) {
          const response = await fetch('/api/supervise/review', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ supervisorId: supervisor, workerId: agent.cloneOf || agent.id, taskId: task.id, prompt, result: task.result, outputFile: task.outputFile })});
          review = await response.json();
          if (review.verdict === 'STOPPED') throw Error(agent.name + '’s task was stopped and is unrated.');
          if (!response.ok || !Number.isFinite(review.score)) throw Error('Supervisor could not verify ' + agent.name + '’s submission.');
          if (!review.recreate || attempt === 1) break;
          const redo = await fetch('/api/tasks', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({agent:agent.cloneOf || agent.id, prompt:review.recreatePrompt, mode:'fix', continuation:{priorPrompt:prompt, priorResult:task.result, outputFile:task.outputFile}})});
          const job = await redo.json();
          if (!redo.ok || !job.id) throw Error('Could not start the requested revision.');
          task = completed[index] = await pollTask(job.id);
        }
        scores.push(review.score);
        notes.push(agent.name + ' · ' + review.score + '/100\n' + review.comment);
      }
      const [ratingA, ratingB] = scores;
      const winnerCode = ratingA === ratingB ? 'TIE' : ratingA > ratingB ? 'A' : 'B';
      const winnerName = winnerCode === 'TIE' ? 'Tie' : competitors[winnerCode === 'A' ? 0 : 1].name;
      const reviewText = notes.join('\n\n');
      if (results) results.innerHTML = `<div class="settings-card versus-complete"><div class="versus-winner"><span>AUTOMATIC SUPERVISOR VERDICT</span><strong>${escapeHtml(winnerName)}</strong><small>Rated by ${escapeHtml(supervisorAgent.name)}</small></div><div class="dual-result-grid">${resultCards(ratingA, ratingB)}</div><article class="versus-supervisor-review"><p class="eyebrow">FULL REVIEW</p><p>${escapeHtml(reviewText)}</p></article></div>`;
      const comparisonRecord = { id: `comparison_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, prompt, agentAId: firstAgent.id, agentAName: firstAgent.name, resultA: completed[0]?.result || "", ratingA, agentBId: secondAgent.id, agentBName: secondAgent.name, resultB: completed[1]?.result || "", ratingB, supervisorId: supervisorAgent.id, supervisorName: supervisorAgent.name, review: reviewText, winner: winnerName, status: "completed", createdAt: Date.now(), completedAt: Date.now() };
      const historyResponse = await fetch("/api/comparisons", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(comparisonRecord) });
      if (historyResponse.ok) { state.comparisonHistory = [comparisonRecord, ...(state.comparisonHistory || [])].slice(0, 100); renderComparisonHistory(); }
      addActivity(`${supervisorAgent.name} rated Agent vs Agent`, `${firstAgent.name} vs ${secondAgent.name} · ${winnerName}`, { type: "task" }); await saveState(true); if (state.settings?.notifications?.soundOnTaskComplete !== false) completionSound();
      if (status) status.textContent = `Automatic review complete · ${winnerName}${winnerCode === "TIE" ? "" : " wins"}.`;
    } catch (error) { if (status) status.textContent = error.message || "Agent vs Agent failed."; if (results) results.innerHTML = `<div class="settings-card versus-error"><strong>Comparison stopped</strong><p>${escapeHtml(error.message || "The match could not finish.")}</p></div>`; }
    finally { if (runButton) runButton.disabled = false; renderDualRunSelectors(); }
  }

  function render() {
    renderCounts();
    renderHome5();
    renderLibrary();
    renderHomeRoom();
    renderMessages();
    if (state.page === "messages") renderRuxtInbox();
    renderForum();
    renderActivity();
    updateProfileChip();
    updateHeaderLabels();
    if (state.page === "settings") renderSettings();
  }

  function updateHeaderLabels() {
    const first = ownerFirstName();
    const inboxButton = $("#openRuxtInboxBtn");
    if (inboxButton) {
      const count = $("#ruxtInboxCount");
      inboxButton.textContent = `✉ ${first}'s inbox`;
      if (count) inboxButton.appendChild(count);
    }
    const owner = $("#ruxtInboxOwner");
    if (owner) owner.textContent = first;
  }

  function updateProfileChip() {
    const profile = state.settings?.profile || {};
    const name = ownerName();
    const chip = $(".profile");
    if (!chip) return;
    const mark = name.trim().charAt(0).toUpperCase() || "✦";
    chip.innerHTML = `<span>${escapeHtml(mark)}</span><div>${escapeHtml(name)}<small>Personal workspace</small></div>`;
  }

  function applyHomeLayout() {
    const layout = state.settings?.workspace?.homeLayout || {};
    const shelf = $("#agentGrid");
    const empty = $("#emptyState");
    const room = $("#roomPreview");
    if (shelf) shelf.hidden = layout.showAgents === false;
    if (empty) empty.hidden = layout.showAgents === false;
    if (room) room.hidden = layout.showRoom === false;
    const messages = $("#homeMessages")?.closest("section");
    const threads = $("#homeForum")?.closest("section");
    const activity = $("#homeActivity");
    if (messages) messages.hidden = layout.showMessages === false;
    if (threads) threads.hidden = layout.showThreads === false;
    if (activity) activity.hidden = layout.showActivity === false;
  }

  function renderEmergencyStopBanner() {
    const on = Boolean(state.settings?.security?.emergencyStop);
    document.body.classList.toggle("emergency-stop-on", on);
    let banner = $("#emergencyStopBanner");
    if (!on) { banner?.remove(); return; }
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "emergencyStopBanner";
      banner.className = "emergency-stop-banner";
      banner.setAttribute("role", "status");
      banner.innerHTML = `<span class="emergency-stop-dot" aria-hidden="true"></span><strong>Emergency stop is on.</strong><span>RuXt will not start agent tasks.</span><button type="button" class="outline" data-emergency-off>Turn off</button>`;
      banner.querySelector("[data-emergency-off]").addEventListener("click", async () => {
        state.settings.security = { ...(state.settings.security || {}), emergencyStop: false };
        if ($("#setSecurityEmergency")) $("#setSecurityEmergency").checked = false;
        await saveSettingsSection("security", "#securitySavedNote", "Emergency stop turned off. Agents can work again.").catch(() => {});
      });
      document.body.appendChild(banner);
    }
  }

  function applyWorkspacePreferences() {
    renderEmergencyStopBanner();
    const workspace = state.settings.workspace || {};
    document.body.classList.toggle("density-compact", workspace.density === "compact");
    document.body.classList.toggle("density-spacious", workspace.density === "spacious");
    document.body.classList.toggle("reduce-motion", Boolean(workspace.reduceMotion));
    document.body.classList.toggle("high-contrast", Boolean(workspace.highContrast));
    document.body.classList.toggle("large-targets", Boolean(workspace.accessibility?.largeTargets));
    document.documentElement.style.setProperty("--ruxt-text-scale", `${Number(workspace.accessibility?.textScale || 100) / 100}`);
    document.title = workspace.workspaceName ? `${workspace.workspaceName} · RuXt` : "ruxt — AI agents at work";
    applyHomeLayout();
  }

  function syncWorkspaceBrandingFields() {
    const workspace = state.settings.workspace || {};
    const tagline = state.settings.theme?.tagline || "";
    const fields = [
      ["#setWorkspaceName", workspace.workspaceName],
      ["#setOrganizationName", workspace.organizationName],
      ["#setCustomizeWorkspaceName", workspace.workspaceName],
      ["#setCustomizeOrganizationName", workspace.organizationName],
      ["#setCustomizeTagline", tagline],
    ];
    fields.forEach(([selector, value]) => {
      const node = $(selector);
      if (node && value != null) node.value = value;
    });
    if ($("#brandingPreviewName")) $("#brandingPreviewName").textContent = workspace.workspaceName || "RuXt";
    if ($("#brandingPreviewTagline")) $("#brandingPreviewTagline").textContent = tagline || "Your local AI workspace";
  }

  function setThemeVars(vars) {
    const root = document.documentElement;
    Object.entries(vars || {}).forEach(([key, value]) => root.style.setProperty(key, value));
    if ($("#swatchBg")) $("#swatchBg").style.background = vars["--bg"] || "#eef1f5";
    if ($("#swatchSurface")) $("#swatchSurface").style.background = vars["--surface"] || "#fff";
    if ($("#swatchAccent")) $("#swatchAccent").style.background = vars["--ruxt"] || vars["--accent"] || "#143228";
    if ($("#swatchSidebar")) $("#swatchSidebar").style.background = vars["--sidebar"] || "#1a2330";
  }

  function clearThemeBodyClasses() {
    const doomed = [...document.body.classList].filter((name) =>
      name.startsWith("theme-motion-") ||
      name.startsWith("theme-radius-") ||
      name.startsWith("theme-cards-") ||
      name.startsWith("theme-brand-") ||
      name === "theme-alive"
    );
    doomed.forEach((name) => document.body.classList.remove(name));
  }

  function applyThemeDecor(treatment = {}) {
    const host = $("#themeDecor");
    if (!host) return;
    const decorations = Array.isArray(treatment.decorations) ? treatment.decorations : [];
    const bits = [];
    if (decorations.includes("orbs")) bits.push(`<span class="decor-orb a"></span><span class="decor-orb b"></span>`);
    if (decorations.includes("grain")) bits.push(`<span class="decor-grain"></span>`);
    if (decorations.includes("ribbon")) bits.push(`<span class="decor-ribbon"></span>`);
    if (decorations.includes("grid")) bits.push(`<span class="decor-grid"></span>`);
    host.innerHTML = bits.join("");
  }

  function applyThemeCss(css) {
    let style = $("#ruxtThemeLiveCss");
    if (!style) {
      style = document.createElement("style");
      style.id = "ruxtThemeLiveCss";
      document.head.appendChild(style);
    }
    style.textContent = String(css || "");
  }

  function applyThemeExtras(theme = {}) {
    clearThemeBodyClasses();
    const motion = theme.motion || "calm";
    const treatment = theme.treatment || { radius: "soft", cards: "flat", brand: "plain", decorations: [] };
    document.body.classList.add("theme-alive");
    document.body.classList.add(`theme-motion-${motion}`);
    document.body.classList.add(`theme-radius-${treatment.radius || "soft"}`);
    document.body.classList.add(`theme-cards-${treatment.cards || "flat"}`);
    document.body.classList.add(`theme-brand-${treatment.brand || "plain"}`);
    document.body.dataset.themeId = theme.id || "ruxt";
    document.body.classList.toggle("theme-builtin", Boolean(theme.builtin));
    document.body.dataset.themeMotion = motion;
    applyThemeDecor(treatment);
    applyThemeCss(theme.css || "");
  }

  function applyThemeFromSettings() {
    const themeSettings = state.settings.theme || {};
    if (Object.prototype.hasOwnProperty.call(themeSettings, "backgroundImage")) delete themeSettings.backgroundImage;
    const active = findTheme(themeSettings.activeId || themeSettings.preset || "ruxt");
    // A built-in theme always uses its own look, so older saved colors or CSS
    // can't mix with the scoped styles in themes-default.css.
    const builtinActive = Boolean(active?.builtin);
    const vars = builtinActive ? active.vars : (themeSettings.vars || active?.vars || themePresets.ruxt.vars);
    const packageTheme = {
      ...(active || {}),
      id: active?.id || "ruxt",
      vars,
      css: builtinActive ? "" : (themeSettings.css != null ? themeSettings.css : (active?.css || "")),
      motion: builtinActive ? active.motion : (themeSettings.motion || active?.motion || "calm"),
      treatment: builtinActive ? active.treatment : (themeSettings.treatment || active?.treatment || { radius: "soft", cards: "flat", brand: "plain", decorations: ["grain"] })
    };
    const themedVars = withSidebarDerived(vars);
    if (themeSettings.customAccent) themedVars["--accent"] = themeSettings.customAccent;
    setThemeVars(themedVars);
    document.body.style.backgroundImage = "";
    document.body.style.backgroundSize = "";
    document.body.style.backgroundAttachment = "";
    const gameArena = $("#gameArena");
    if (gameArena) gameArena.style.backgroundImage = "";
    applyThemeExtras(packageTheme);
    applyWorkspaceLogo(themeSettings.logo);
    const favicon = !isDefaultRuxtLogo(themeSettings.favicon) ? themeSettings.favicon : (!isDefaultRuxtLogo(themeSettings.logo) ? themeSettings.logo : RUXT_FAVICON);
    let faviconLink = document.querySelector('link[rel="icon"]');
    if (!faviconLink) { faviconLink = document.createElement("link"); faviconLink.rel = "icon"; document.head.appendChild(faviconLink); }
    faviconLink.href = favicon;
    if ($("#brandingLogoPreview")) $("#brandingLogoPreview").src = brandMarkSrc(themeSettings.logo);
    if ($("#brandingFaviconPreview")) $("#brandingFaviconPreview").src = favicon === RUXT_FAVICON ? RUXT_MARK : favicon;
    const touchIcon = document.querySelector('link[rel="apple-touch-icon"]');
    if (touchIcon) touchIcon.href = favicon === RUXT_FAVICON ? RUXT_MARK : favicon;
    if ($("#brandingPreviewName")) $("#brandingPreviewName").textContent = state.settings.workspace?.workspaceName || "RuXt";
    if ($("#brandingPreviewTagline")) $("#brandingPreviewTagline").textContent = themeSettings.tagline || "Your local AI workspace";
    if ($("#themeStageTitle")) $("#themeStageTitle").textContent = active?.name || "Living room for RuXt";
    if ($("#themeStageSub")) {
      $("#themeStageSub").textContent = active?.summary
        || themeSettings.idea
        || "Connected AI tools reshape color, motion, and the dashboard’s atmosphere from your idea.";
    }
    if ($("#themePreviewLabel")) {
      const idea = themeSettings.idea || active?.idea || "";
      $("#themePreviewLabel").textContent = idea
        ? `Idea · ${idea.slice(0, 64)}${idea.length > 64 ? "…" : ""}`
        : (active?.builtin ? "Built-in atmosphere" : "Composed atmosphere");
    }
    if ($("#themeMotionLabel")) {
      const motion = packageTheme.motion || "calm";
      const brand = packageTheme.treatment?.brand || "plain";
      $("#themeMotionLabel").textContent = `Motion · ${motion} · brand ${brand}`;
    }
    renderThemeLibrary();
  }

  function renderThemeLibrary() {
    const box = $("#themeLibrary");
    if (!box) return;
    const activeId = state.settings.theme?.activeId || state.settings.theme?.preset || "ruxt";
    const themes = themeLibrary();
    const safeColor = (value, fallback) => {
      const text = String(value || "").trim();
      return /^#[0-9a-f]{3,8}$/i.test(text) || /^(rgb|hsl)a?\([\d\s.,%]+\)$/i.test(text) ? text : fallback;
    };
    const sourceLabel = (theme) => theme.builtin ? "RuXt default"
      : theme.source === "codex" ? "Made with Codex"
      : theme.source === "claude" ? "Made with Claude"
      : theme.source === "local" ? "Made with local AI"
      : theme.source ? `Made with ${String(theme.source).replace(/^./, (c) => c.toUpperCase())}` : "Custom";
    const renderCards = (items) => items.map((theme) => {
      const vars = theme.vars || {};
      const accent = safeColor(vars["--ruxt"] || vars["--accent"], "#143228");
      const accentSoft = safeColor(vars["--ruxt-soft"] || vars["--accent-soft"], "#e7efeb");
      const sidebar = safeColor(vars["--sidebar"], "#1a2330");
      const sidebarActive = safeColor(vars["--sidebar-active"], "#2b3a4d");
      const sidebarText = safeColor(vars["--sidebar-text"], "#d7dee8");
      const bg = safeColor(vars["--bg"], "#eef1f5");
      const surface = safeColor(vars["--surface"], "#ffffff");
      const ink = safeColor(vars["--ink"], "#161a22");
      const line = safeColor(vars["--line"], "#e4e7ec");
      const isActive = theme.id === activeId;
      const motion = theme.motion || theme.packageTheme?.motion || "";
      const meta = theme.builtin && theme.summary ? theme.summary : [sourceLabel(theme), motion ? `${motion.replace(/^./, (c) => c.toUpperCase())} motion` : ""].filter(Boolean).join(" · ");
      const features = theme.builtin && Array.isArray(theme.features) && theme.features.length ? `<span class="tcard-features">${theme.features.map((f) => `<i>${escapeHtml(f)}</i>`).join("")}</span>` : "";
      const style = `--tp-accent:${accent};--tp-accent-soft:${accentSoft};--tp-sidebar:${sidebar};--tp-sidebar-active:${sidebarActive};--tp-sidebar-text:${sidebarText};--tp-bg:${bg};--tp-surface:${surface};--tp-ink:${ink};--tp-line:${line}`;
      return `
        <article class="theme-orb tcard ${isActive ? "active" : ""} ${theme.builtin ? `tcard-builtin tcard-${escapeHtml(theme.id)}` : ""}" data-theme-id="${escapeHtml(theme.id)}" style="${escapeHtml(style)}" role="button" tabindex="0" aria-label="${escapeHtml(`${theme.name || "Theme"}${isActive ? ", in use" : ""}`)}">
          ${theme.builtin ? "" : `<span class="theme-orb-actions"><button type="button" data-theme-action="delete" title="Delete theme" aria-label="Delete ${escapeHtml(theme.name || "theme")}">×</button></span>`}
          <span class="tcard-preview" data-theme-action="apply" aria-hidden="true">
            <span class="tcard-side"><i class="tcard-logo"></i><i></i><i class="on"></i><i></i><i></i></span>
            <span class="tcard-main">
              <span class="tcard-top"><i></i><b></b></span>
              <span class="tcard-panel"><i class="t1"></i><i class="t2"></i><span class="tcard-row"><b class="btn"></b><b class="chip"></b></span></span>
              <span class="tcard-tiles"><i></i><i></i><i></i></span>
            </span>
          </span>
          <span class="theme-orb-info tcard-info" data-theme-action="apply">
            <span class="tcard-text"><strong>${escapeHtml(theme.name || "Theme")}</strong><small>${escapeHtml(meta)}</small></span>${features}
            <span class="tcard-foot"><span class="tcard-swatches" aria-hidden="true"><i style="background:${accent}"></i><i style="background:${sidebar}"></i><i style="background:${bg}"></i><i style="background:${surface}"></i></span>${isActive ? `<em class="tcard-badge">In use</em>` : `<em class="tcard-apply">Apply</em>`}</span>
          </span>
        </article>`;
    }).join("");
    const created = themes.filter((theme) => !theme.builtin);
    const defaults = themes.filter((theme) => theme.builtin);
    box.innerHTML = `
      <section class="theme-library-group theme-created-group">
        <div class="theme-library-heading"><div><p class="eyebrow">YOUR CREATIONS</p><h3>AI-created themes</h3></div><span>${created.length} saved</span></div>
        <div class="theme-library-grid">${created.length ? renderCards(created) : `<div class="theme-library-empty">Your generated themes will appear here after you create one above.</div>`}</div>
      </section>
      <section class="theme-library-group theme-default-group">
        <div class="theme-library-heading"><div><p class="eyebrow">RUXT STARTING POINTS</p><h3>Default themes</h3></div><span>${defaults.length} included</span></div>
        <div class="theme-library-grid">${renderCards(defaults)}</div>
      </section>`;
  }

  function activateTheme(themeId, extra = {}) {
    const theme = findTheme(themeId);
    if (!theme) return;
    const previousId = state.settings.theme?.activeId || state.settings.theme?.preset || "ruxt";
    state.settings.theme = {
      ...state.settings.theme,
      activeId: theme.id,
      preset: theme.builtin ? theme.id : "custom",
      idea: theme.idea || "",
      vars: { ...theme.vars },
      css: theme.css || "",
      motion: theme.motion || "calm",
      treatment: theme.treatment || { radius: "soft", cards: "flat", brand: "plain", decorations: ["grain"] },
      library: Array.isArray(state.settings.theme.library) ? state.settings.theme.library : [],
      logo: state.settings.theme.logo || "./ruxt-logo.png",
      // An accent picked for the previous theme must not paint over a newly chosen one.
      ...(previousId !== theme.id ? { customAccent: "" } : {}),
      ...extra
    };
    applyThemeFromSettings();
    // Built-in themes are product presets, not user events. Only a newly
    // selected custom/AI-created theme should produce a Fun Hub reaction.
    if (state.ready && previousId !== theme.id && !theme.builtin) queueFunThemeChange(theme);
  }

  function queueFunThemeChange(theme) {
    const author = chooseFunAgent();
    if (!author || !theme?.name) return;
    const peers = activeColleagues().filter((agent) => agent.id !== author.id && !isSupervisorAgent(agent));
    const peer = pick(peers) || null;
    const themeName = String(theme.name).trim();
    const context = { toName: firstName(peer || author), fromName: firstName(author), themeName, subject: themeName, duty: dutyPhrase(author), owner: OWNER };
    const opening = composeAgentMessage(author, "funThemeChange", context) || "";
    const reply = peer && (composeAgentMessage(peer, "funThemeChangeReply", { ...context, toName: firstName(author) }) || "");
    createFunEventThread({ type: "theme-change", narrator: author, peer, subject: themeName, eventId: `theme:${theme.id}`, opening, reply, titleHint: themeName }).catch(() => {});
  }

  function upsertCustomTheme(theme) {
    const library = Array.isArray(state.settings.theme.library) ? [...state.settings.theme.library] : [];
    const index = library.findIndex((item) => item.id === theme.id);
    if (index >= 0) library[index] = theme;
    else library.unshift(theme);
    state.settings.theme.library = library.slice(0, 40);
  }

  function removeCustomTheme(themeId) {
    state.settings.theme.library = (state.settings.theme.library || []).filter((theme) => theme.id !== themeId);
    if ((state.settings.theme.activeId || "ruxt") === themeId) activateTheme("ruxt");
    else renderThemeLibrary();
  }

  function withSidebarDerived(vars) {
    const next = { ...vars };
    const sidebar = next["--sidebar"] || "#1a2330";
    next["--sidebar-panel"] = next["--sidebar-panel"] || sidebar;
    next["--sidebar-hover"] = next["--sidebar-hover"] || sidebar;
    next["--sidebar-active"] = next["--sidebar-active"] || sidebar;
    return next;
  }

  function themeFromIdea(idea) {
    const text = String(idea || "").toLowerCase();
    let base = { ...themePresets.ruxt.vars };
    let preset = "ruxt";
    if (/dark|night|black|focus|dim/.test(text)) { base = { ...themePresets.dark.vars }; preset = "dark"; }
    else if (/ocean|blue|teal|sea|calm water/.test(text)) { base = { ...themePresets.ocean.vars }; preset = "ocean"; }
    else if (/sand|warm|cream|wood|coffee|beige/.test(text)) { base = { ...themePresets.sand.vars }; preset = "sand"; }
    else if (/light|bright|clean|white|minimal/.test(text)) { base = { ...themePresets.light.vars }; preset = "light"; }
    else if (/green|forest|ruxt|nature/.test(text)) { base = { ...themePresets.ruxt.vars }; preset = "ruxt"; }

    if (/navy|midnight/.test(text)) {
      base["--sidebar"] = "#101722";
      base["--sidebar-line"] = "#243041";
      base["--sidebar-text"] = "#dce3ed";
    }
    if (/cream|ivory|off[- ]white/.test(text)) base["--bg"] = "#f6f1ea";
    if (/soft|gentle|muted|pastel/.test(text)) {
      base["--line"] = "#e7ebe8";
      base["--accent-soft"] = base["--ruxt-soft"] || "#e7efeb";
    }
    if (/high contrast|sharp|bold/.test(text)) {
      base["--ink"] = "#0d1117";
      base["--line"] = "#cfd6de";
    }
    if (/no neon|not neon|avoid neon|no glow/.test(text)) {
      if (base["--accent"] === "#7eb6ff") base["--accent"] = "#5b8fd6";
    }
    if (/forest|deep green|ruxt green/.test(text)) {
      base["--ruxt"] = "#143228";
      base["--accent"] = "#143228";
      base["--ruxt-soft"] = "#e7efeb";
    }
    if (/gold|amber/.test(text)) {
      base["--ruxt"] = "#9a6b2f";
      base["--accent"] = "#9a6b2f";
      base["--ruxt-soft"] = "#f7eedf";
    }
    if (/purple|violet/.test(text)) {
      base["--ruxt"] = "#5b4b8a";
      base["--accent"] = "#5b4b8a";
      base["--ruxt-soft"] = "#eee9f7";
    }
    if (/sidebar light|light sidebar/.test(text)) {
      base["--sidebar"] = "#ffffff";
      base["--sidebar-line"] = "#e4e7ec";
      base["--sidebar-text"] = "#424954";
      base["--sidebar-muted"] = "#8a929e";
    }
    if (/sidebar dark|dark sidebar/.test(text)) {
      base["--sidebar"] = "#1a2330";
      base["--sidebar-line"] = "#2a3545";
      base["--sidebar-text"] = "#d7dee8";
      base["--sidebar-muted"] = "#8b98ab";
    }
    if (preset === "light" || /sidebar light|light sidebar/.test(text)) {
      base["--sidebar-panel"] = "#ffffff";
      base["--sidebar-hover"] = "#eef1f5";
      base["--sidebar-active"] = "#eaf1ff";
    } else if (preset === "dark") {
      base["--sidebar-panel"] = "#0b1017";
      base["--sidebar-hover"] = "#1a2433";
      base["--sidebar-active"] = "#243247";
    } else if (preset === "ocean") {
      base["--sidebar-panel"] = "#0f2d36";
      base["--sidebar-hover"] = "#184550";
      base["--sidebar-active"] = "#1f5562";
    } else if (preset === "sand") {
      base["--sidebar-panel"] = "#2f2116";
      base["--sidebar-hover"] = "#4a3422";
      base["--sidebar-active"] = "#5a4029";
    } else {
      base["--sidebar-panel"] = "#121925";
      base["--sidebar-hover"] = "#243041";
      base["--sidebar-active"] = "#2b3a4d";
    }
    return { preset, vars: withSidebarDerived(base) };
  }

  // ---- Settings → Automation: scheduled jobs (server: lib/automation.js) ----
  const AUTO_SCHEDULE_TEXT = { daily: "Every day", weekdays: "Weekdays", weekly: "Every", hourly: "Every hour", "every-15m": "Every 15 minutes", manual: "Only when you click Run now" };
  const AUTO_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const AUTO_STATUS = { "awaiting-approval": "Waiting for you", queued: "Queued", running: "Running", completed: "Done", failed: "Failed", cancelled: "Stopped", skipped: "Skipped" };
  const automationUi = { data: null, editingId: null, seenWaiting: new Set(), timer: null };

  function automationAgentName(id) { return state.agents.find((agent) => agent.id === id)?.name || "Removed agent"; }
  function automationWhen(job) {
    if (job.schedule === "hourly") return `Every hour at :${String(job.time || "09:00").split(":")[1] || "00"}`;
    if (job.schedule === "weekly") return `Every ${AUTO_DAYS[Number(job.weekday) || 0]} at ${job.time}`;
    if (job.schedule === "daily" || job.schedule === "weekdays") return `${AUTO_SCHEDULE_TEXT[job.schedule]} at ${job.time}`;
    return AUTO_SCHEDULE_TEXT[job.schedule] || job.schedule;
  }
  function automationTime(at) {
    if (!at) return "";
    const date = new Date(at); const today = new Date();
    const sameDay = date.toDateString() === today.toDateString();
    const tomorrow = new Date(today.getTime() + 86400000).toDateString() === date.toDateString();
    const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return sameDay ? `today ${time}` : tomorrow ? `tomorrow ${time}` : `${date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} ${time}`;
  }

  async function automationRequest(path, body) {
    const response = await fetch(path, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) throw Error(payload.error || "Automation request failed.");
    return payload;
  }

  async function loadAutomation() {
    try { automationUi.data = await automationRequest("/api/automation"); }
    catch (error) { if ($("#automationStatus")) $("#automationStatus").textContent = error.message; return; }
    noticeAutomationChanges(automationUi.data);
    renderAutomation();
  }

  function renderAutomation() {
    const data = automationUi.data; if (!data || !$("#automationJobs")) return;
    const s = data.settings || {};
    const badge = $("#automationBadge");
    if (badge) {
      const paused = s.enabled && data.state?.pausedReason;
      badge.textContent = !s.enabled ? "Off" : paused ? "Paused" : "On";
      badge.className = `sx-badge ${s.enabled && !paused ? "is-live" : "is-soon"}`;
    }
    const enabledJobs = data.jobs.filter((job) => job.enabled && job.schedule !== "manual");
    const next = enabledJobs.map((job) => job.nextRunAt).filter(Boolean).sort((a, b) => a - b)[0];
    if ($("#automationStatus")) $("#automationStatus").textContent = !s.enabled
      ? (data.jobs.length ? "Automation is off: scheduled jobs will not start. Run now still works." : "Turn this on, then add a job below.")
      : data.state?.pausedReason ? `Paused: ${data.state.pausedReason} Jobs start again when that changes.`
      : next ? `Next run ${automationTime(next)}.` : "On. No scheduled job is due.";

    const approvals = data.runs.filter((run) => run.status === "awaiting-approval");
    const box = $("#automationApprovals");
    if (box) {
      box.hidden = !approvals.length;
      box.innerHTML = approvals.map((run) => {
        const job = data.jobs.find((item) => item.id === run.jobId) || {};
        return `<div class="auto-approval"><div><strong>${escapeHtml(job.name || "Scheduled job")}</strong><small>${escapeHtml(automationAgentName(job.agentId))} · due ${escapeHtml(automationTime(run.dueAt))}${s.dryRun ? " · dry run" : ""}</small></div><div class="auto-actions"><button type="button" class="outline" data-auto-skip="${escapeHtml(run.id)}">Skip</button><button type="button" class="outline auto-primary" data-auto-approve="${escapeHtml(run.id)}">Approve</button></div></div>`;
      }).join("");
    }

    $("#automationJobs").innerHTML = data.jobs.length ? data.jobs.map((job) => {
      const agent = state.agents.find((item) => item.id === job.agentId);
      const active = data.runs.find((run) => run.jobId === job.id && ["awaiting-approval", "queued", "running"].includes(run.status));
      const status = active ? AUTO_STATUS[active.status] : job.lastStatus ? `Last run: ${AUTO_STATUS[job.lastStatus] || job.lastStatus} ${automationTime(job.lastRunAt)}` : "Not run yet";
      const nextText = job.enabled && job.schedule !== "manual" && job.nextRunAt ? ` · next ${automationTime(job.nextRunAt)}` : (!job.enabled ? " · paused" : "");
      return `<article class="auto-job${job.enabled ? "" : " is-paused"}">
        ${agent ? avatarHtml(agent, "avatar auto-avatar") : `<span class="auto-avatar auto-avatar-empty">?</span>`}
        <div class="auto-job-main"><strong>${escapeHtml(job.name)}</strong><small>${escapeHtml(automationAgentName(job.agentId))} · ${escapeHtml(automationWhen(job))}${escapeHtml(nextText)}</small><span class="auto-chip is-${escapeHtml(active?.status || job.lastStatus || "none")}">${escapeHtml(status)}</span></div>
        <div class="auto-actions"><button type="button" class="outline" data-auto-run="${escapeHtml(job.id)}"${active ? " disabled" : ""}>Run now</button><button type="button" class="outline" data-auto-toggle="${escapeHtml(job.id)}">${job.enabled ? "Pause" : "Resume"}</button><button type="button" class="outline" data-auto-edit="${escapeHtml(job.id)}">Edit</button><button type="button" class="outline auto-del" data-auto-delete="${escapeHtml(job.id)}" aria-label="Delete ${escapeHtml(job.name)}">Delete</button></div>
      </article>`;
    }).join("") : `<p class="sx-hint">No jobs yet. Add one to let an agent do something on a schedule, like a morning summary.</p>`;

    const runs = data.runs.filter((run) => run.status !== "awaiting-approval").slice(0, 8);
    if ($("#automationRunsGroup")) $("#automationRunsGroup").hidden = !runs.length;
    if ($("#automationRuns")) $("#automationRuns").innerHTML = runs.map((run) => {
      const job = data.jobs.find((item) => item.id === run.jobId);
      const when = run.finishedAt || run.startedAt || run.dueAt;
      const tags = [run.manual ? "Run now" : "Scheduled", run.dryRun ? "dry run" : "", run.attempt > 1 ? `retry ${run.attempt - 1}` : ""].filter(Boolean).join(" · ");
      return `<details class="auto-run"><summary><span class="auto-chip is-${escapeHtml(run.status)}">${escapeHtml(AUTO_STATUS[run.status] || run.status)}</span><strong>${escapeHtml(job?.name || "Deleted job")}</strong><small>${escapeHtml(tags)} · ${escapeHtml(automationTime(when))}</small></summary>${run.result ? `<p>${escapeHtml(run.result)}</p>` : `<p class="auto-muted">${run.status === "queued" && run.dueAt > Date.now() ? `Will try again ${escapeHtml(automationTime(run.dueAt))}.` : "No result yet."}</p>`}</details>`;
    }).join("");
  }

  function noticeAutomationChanges(data) {
    if (!data) return;
    const waiting = (data.runs || []).filter((run) => run.status === "awaiting-approval");
    const fresh = waiting.filter((run) => !automationUi.seenWaiting.has(run.id));
    waiting.forEach((run) => automationUi.seenWaiting.add(run.id));
    const settingsBtn = document.querySelector('.side-nav [data-page="settings"]');
    if (settingsBtn) {
      let dot = settingsBtn.querySelector(".auto-nav-badge");
      if (waiting.length && !dot) { dot = document.createElement("b"); dot.className = "auto-nav-badge"; settingsBtn.appendChild(dot); }
      if (dot) { if (waiting.length) { dot.textContent = String(waiting.length); dot.title = `${waiting.length} scheduled job${waiting.length > 1 ? "s" : ""} waiting for your OK`; } else dot.remove(); }
    }
    if (fresh.length && state.ready) toast(`${fresh.length} scheduled job${fresh.length > 1 ? "s are" : " is"} waiting for your OK in Settings → Automation.`);
    // Log finished runs once in Activity.
    const seenKey = "ruxt.automationSeenAt";
    const seenAt = Number(localStorage.getItem(seenKey) || 0);
    const finished = (data.runs || []).filter((run) => run.finishedAt && run.finishedAt > seenAt && ["completed", "failed"].includes(run.status));
    if (seenAt) finished.reverse().forEach((run) => {
      const job = (data.jobs || []).find((item) => item.id === run.jobId);
      if (!job) return;
      addActivity(run.status === "completed" ? `Scheduled job done: ${job.name}` : `Scheduled job failed: ${job.name}`, `${automationAgentName(job.agentId)}${run.dryRun ? " · dry run" : ""}`, { type: "task", agentId: job.agentId, taskId: run.taskId ? `auto-${run.taskId}` : null });
    });
    const latest = Math.max(seenAt, Date.now() - 1000, ...finished.map((run) => run.finishedAt));
    if (!seenAt || finished.length) localStorage.setItem(seenKey, String(latest));
    if (finished.length && seenAt) saveState();
  }

  function openAutomationForm(job = null) {
    automationUi.editingId = job?.id || null;
    const select = $("#autoJobAgent");
    if (select) select.innerHTML = state.agents.filter((agent) => !agent.removed).map((agent) => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.name)}${agent.role ? ` — ${escapeHtml(agent.role)}` : ""}</option>`).join("");
    if (select) select.value = job?.agentId || state.selected?.id || select.options[0]?.value || "";
    $("#autoJobSchedule").value = job?.schedule || "daily";
    $("#autoJobTime").value = job?.time || "09:00";
    $("#autoJobWeekday").value = String(job?.weekday ?? 1);
    $("#autoJobPrompt").value = job?.prompt || "";
    $("#autoJobName").value = job?.name || "";
    $("#autoJobSave").textContent = job ? "Save job" : "Add job";
    $("#autoJobError").textContent = "";
    syncAutomationFormFields();
    $("#automationAddJob").hidden = false;
    $("#autoJobNew").hidden = true;
    $("#autoJobPrompt").focus();
  }
  function closeAutomationForm() { automationUi.editingId = null; $("#automationAddJob").hidden = true; $("#autoJobNew").hidden = false; }
  function syncAutomationFormFields() {
    const schedule = $("#autoJobSchedule")?.value;
    if ($("#autoJobTimeField")) $("#autoJobTimeField").hidden = ["manual", "every-15m"].includes(schedule);
    if ($("#autoJobTimeLabel")) $("#autoJobTimeLabel").textContent = schedule === "hourly" ? "Minute past the hour" : "Time";
    if ($("#autoJobWeekdayField")) $("#autoJobWeekdayField").hidden = schedule !== "weekly";
  }

  function bindAutomationPanel() {
    const panel = $("#settingsAutomationPanel"); if (!panel || panel.dataset.autoBound) return;
    panel.dataset.autoBound = "1";
    $("#autoJobNew")?.addEventListener("click", () => openAutomationForm());
    $("#autoJobCancel")?.addEventListener("click", closeAutomationForm);
    $("#autoJobSchedule")?.addEventListener("change", syncAutomationFormFields);
    $("#autoJobSave")?.addEventListener("click", async () => {
      const button = $("#autoJobSave"); button.disabled = true;
      try {
        automationUi.data = await automationRequest("/api/automation/jobs", { id: automationUi.editingId || undefined, agentId: $("#autoJobAgent").value, schedule: $("#autoJobSchedule").value, time: $("#autoJobTime").value, weekday: Number($("#autoJobWeekday").value), prompt: $("#autoJobPrompt").value, name: $("#autoJobName").value });
        toast(automationUi.editingId ? "Job saved." : "Job added.");
        closeAutomationForm(); renderAutomation();
      } catch (error) { $("#autoJobError").textContent = error.message; }
      finally { button.disabled = false; }
    });
    $("#setAutomationEnabled")?.addEventListener("change", () => panel.requestSubmit());
    panel.addEventListener("click", async (event) => {
      const el = event.target.closest("[data-auto-run],[data-auto-toggle],[data-auto-edit],[data-auto-delete],[data-auto-approve],[data-auto-skip]");
      if (!el) return;
      const jobs = automationUi.data?.jobs || [];
      try {
        if (el.dataset.autoEdit) return openAutomationForm(jobs.find((job) => job.id === el.dataset.autoEdit));
        el.disabled = true;
        if (el.dataset.autoRun) { automationUi.data = await automationRequest("/api/automation/jobs/run", { id: el.dataset.autoRun }); toast("Started. The result will show under Recent runs."); }
        if (el.dataset.autoToggle) { const job = jobs.find((item) => item.id === el.dataset.autoToggle); automationUi.data = await automationRequest("/api/automation/jobs", { id: job.id, enabled: !job.enabled }); }
        if (el.dataset.autoDelete) { const job = jobs.find((item) => item.id === el.dataset.autoDelete); if (!window.confirm(`Delete the job “${job?.name || "job"}”?`)) { el.disabled = false; return; } automationUi.data = await automationRequest("/api/automation/jobs/delete", { id: el.dataset.autoDelete }); }
        if (el.dataset.autoApprove || el.dataset.autoSkip) automationUi.data = await automationRequest("/api/automation/runs/decide", { id: el.dataset.autoApprove || el.dataset.autoSkip, approve: Boolean(el.dataset.autoApprove) });
        noticeAutomationChanges(automationUi.data);
        renderAutomation();
      } catch (error) { toast(error.message); el.disabled = false; }
    });
  }

  function startAutomationWatch() {
    clearInterval(automationUi.timer);
    const visible = () => state.page === "settings" && state.settingsTab === "automation";
    automationUi.timer = setInterval(() => { if (document.hidden) return; loadAutomation(); }, 30000);
    loadAutomation();
    return visible;
  }

  // ---- Settings → Diagnostics: recent local logs (server: lib/diagnostics-log.js) ----
  const diagLogUi = { level: "", search: "", limit: 100, bound: false, timer: null };
  const DIAG_AREA = { task: "Task", http: "Request", server: "Server", automation: "Automation", console: "Server", diagnostics: "Logs" };
  function diagBytes(n) { return n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`; }
  async function loadDiagnosticsLogs() {
    const list = $("#diagLogList"); if (!list) return;
    try {
      const params = new URLSearchParams({ limit: String(diagLogUi.limit) });
      if (diagLogUi.level) params.set("level", diagLogUi.level);
      if (diagLogUi.search) params.set("search", diagLogUi.search);
      const data = await (await fetch(`/api/diagnostics/logs?${params}`, { cache: "no-store" })).json();
      const s = data.summary || {};
      if ($("#diagLogSummary")) $("#diagLogSummary").textContent = `Today: ${s.today?.total || 0} entries · ${s.today?.errors || 0} error${s.today?.errors === 1 ? "" : "s"} · ${s.today?.warnings || 0} warning${s.today?.warnings === 1 ? "" : "s"}. ${s.files || 0} file${s.files === 1 ? "" : "s"} (${diagBytes(s.bytes || 0)}) kept for ${s.retainDays || 7} days${s.verbose ? ", detailed" : ""}.`;
      const entries = Array.isArray(data.entries) ? data.entries : [];
      list.innerHTML = entries.length ? entries.map((entry) => {
        const when = new Date(entry.t);
        const sameDay = when.toDateString() === new Date().toDateString();
        const time = `${sameDay ? "" : when.toLocaleDateString([], { month: "short", day: "numeric" }) + " "}${when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
        const detail = entry.detail ? Object.entries(entry.detail).map(([key, value]) => `${key}: ${value}`).join(" · ") : "";
        return `<div class="diag-row is-${escapeHtml(entry.level)}"><span class="diag-time">${escapeHtml(time)}</span><span class="diag-level">${escapeHtml(entry.level === "warn" ? "warning" : entry.level)}</span><span class="diag-msg"><b>${escapeHtml(DIAG_AREA[entry.area] || entry.area)}</b> ${escapeHtml(entry.msg)}${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</span></div>`;
      }).join("") : `<p class="sx-hint">${diagLogUi.level || diagLogUi.search ? "No log entries match." : "No log entries yet."}</p>`;
      if ($("#diagLogMore")) $("#diagLogMore").hidden = entries.length < diagLogUi.limit;
    } catch (error) {
      list.innerHTML = `<p class="sx-hint">Could not read the logs: ${escapeHtml(error.message)}</p>`;
    }
  }
  function bindDiagnosticsLogs() {
    if (diagLogUi.bound || !$("#diagLogList")) return;
    diagLogUi.bound = true;
    $$("[data-diag-level]").forEach((button) => button.addEventListener("click", () => {
      diagLogUi.level = button.dataset.diagLevel || ""; diagLogUi.limit = 100;
      $$("[data-diag-level]").forEach((item) => item.classList.toggle("is-on", item === button));
      loadDiagnosticsLogs();
    }));
    let typing;
    $("#diagLogSearch")?.addEventListener("input", (event) => { clearTimeout(typing); typing = setTimeout(() => { diagLogUi.search = event.target.value.trim(); diagLogUi.limit = 100; loadDiagnosticsLogs(); }, 300); });
    $("#diagLogRefresh")?.addEventListener("click", loadDiagnosticsLogs);
    $("#diagLogMore")?.addEventListener("click", () => { diagLogUi.limit = Math.min(1000, diagLogUi.limit + 200); loadDiagnosticsLogs(); });
  }
  function startDiagnosticsLogs() {
    bindDiagnosticsLogs(); loadDiagnosticsLogs();
    clearInterval(diagLogUi.timer);
    diagLogUi.timer = setInterval(() => {
      if (state.page !== "settings" || state.settingsTab !== "diagnostics") { clearInterval(diagLogUi.timer); return; }
      if (!document.hidden) loadDiagnosticsLogs();
    }, 15000);
  }

  function showSettingsTab(tab) {
    const next = String(tab || "workspace") === "notifications" ? "workspace" : String(tab || "workspace");
    state.settingsTab = next;
    $$("#settingsPage .settings-tab").forEach((button) => {
      const id = button.getAttribute("data-settings-tab") || button.dataset.settingsTab || "";
      button.classList.toggle("active", id === next);
    });
    if ($("#settingsMoreBtn")) $("#settingsMoreBtn").classList.toggle("active", ["models", "integrations", "security", "privacy", "automation", "diagnostics", "updates"].includes(next));
    const panels = {
      profile: "#settingsProfilePanel",
      agents: "#settingsAgentsPanel",
      integrations: "#settingsIntegrationsPanel",
      security: "#settingsSecurityPanel",
      privacy: "#settingsPrivacyPanel",
      automation: "#settingsAutomationPanel",
      diagnostics: "#settingsDiagnosticsPanel",
      updates: "#settingsUpdatesPanel",
      workspace: "#settingsWorkspacePanel",
      activity: "#settingsActivityPanel",
      tools: "#settingsToolsPanel",
      themes: "#settingsThemesPanel",
      about: "#settingsAboutPanel"
    };
    Object.entries(panels).forEach(([name, selector]) => {
      const panel = $(selector);
      if (!panel) return;
      const active = name === next;
      panel.hidden = !active;
      panel.classList.toggle("hidden", !active);
    });
    if (next === "automation") { bindAutomationPanel(); loadAutomation(); }
    if (next === "diagnostics") startDiagnosticsLogs();
    const modelsPanel = $("#settingsModelsPanel");
    if (modelsPanel) { const showModels = next === "tools" || next === "models"; modelsPanel.hidden = !showModels; modelsPanel.classList.toggle("hidden", !showModels); }
    if (next === "models") { state.settingsTab = "tools"; $$("#settingsPage .settings-tab").forEach((button) => button.classList.toggle("active", button.dataset.settingsTab === "tools")); const tools = $("#settingsToolsPanel"); if (tools) { tools.hidden = false; tools.classList.remove("hidden"); } }
    if (next === "privacy") state.loadUamKey?.();
    if (next === "updates") checkForUpdates(false);
  }

  // Settings → Diagnostics: real local checks, each shown as its own row.
  async function runSettingsDiagnostics() {
    const box = $("#diagnosticsPanelStatus");
    const button = $("#runDiagnosticsBtn");
    if (!box) return;
    if (button) { button.disabled = true; button.textContent = "Checking…"; }
    const rows = [];
    const paint = () => { box.innerHTML = rows.map((row) => `<div class="sx-check-row is-${row.state}"><span class="sx-dot"></span><span><strong>${escapeHtml(row.label)}</strong><small>${escapeHtml(row.detail)}</small></span></div>`).join(""); };
    const check = async (label, run) => {
      const row = { label, state: "busy", detail: "Checking…" }; rows.push(row); paint();
      const started = performance.now();
      try { const result = await run(); row.state = result.state || "ok"; row.detail = result.detail; }
      catch (error) { row.state = "bad"; row.detail = error.message || "Failed"; }
      if (row.state === "ok" && !/ms\b/.test(row.detail)) row.detail += ` · ${Math.round(performance.now() - started)} ms`;
      paint();
    };
    const getJson = async (url) => { const response = await fetch(url, { cache: "no-store" }); if (!response.ok) throw Error(`HTTP ${response.status}`); return response.json(); };
    await check("Dashboard bridge", async () => { await getJson("/api/workspace"); return { detail: "Workspace database answers" }; });
    await check("AI Servers", async () => {
      await refreshToolsStatus();
      const connected = (state.toolsSnapshot || []).filter((tool) => tool.connected);
      return connected.length ? { detail: `${connected.length} connected: ${connected.map((tool) => tool.name).slice(0, 4).join(", ")}` } : { state: "warn", detail: "None connected. Open Settings → AI Servers." };
    });
    await check("Local models", async () => {
      await refreshLocalModels();
      const ready = (state.localProviders || []).filter((provider) => provider.connected);
      return ready.length ? { detail: ready.map((provider) => `${provider.name}: ${provider.models?.length || 0} model(s)`).join(" · ") } : { state: "warn", detail: "Ollama and LM Studio are not running (optional)." };
    });
    await check("Memory key", async () => { const payload = await getJson("/api/uam/key"); return payload.keyId ? { detail: `Key ${payload.keyId} is ready` } : { state: "bad", detail: "No memory key" }; });
    await check("Restore points", async () => {
      const payload = await getJson("/api/backups");
      const list = Array.isArray(payload.backups) ? payload.backups : [];
      return list.length ? { detail: `${list.length} restore point(s) on this computer` } : { state: "warn", detail: "No restore points yet. Use Workspace → Create backup." };
    });
    await check("Safety switches", async () => {
      const s = state.settings || {};
      if (s.security?.emergencyStop) return { state: "warn", detail: "Emergency stop is on: no tasks will start." };
      if (s.tools?.localOnly) return { state: "warn", detail: "Local-only mode is on: cloud AI Servers are blocked." };
      return { detail: "Agents can start tasks" };
    });
    if ($("#diagnosticsSavedNote")) $("#diagnosticsSavedNote").textContent = `Last checked ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`;
    if (button) { button.disabled = false; button.textContent = "Run again"; }
  }

  function showCustomizeTab(tab = "themes") {
    const allowed = ["themes", "sounds", "branding", "accessibility", "layout"];
    const next = allowed.includes(tab) ? tab : "themes";
    $$(".customize-subtab").forEach((button) => {
      const active = button.dataset.customizeTab === next;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    $$('[data-customize-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.customizePanel !== next;
    });
  }

  const PROFILE_FIELD_PATHS = {
    setTitle: "personal.title", setFirstName: "personal.firstName", setMiddleName: "personal.middleName",
    setLastName: "personal.lastName", setNameSuffix: "personal.suffix", setPreferredName: "personal.preferredName",
    setFullName: "personal.fullName", setLocalScriptName: "personal.localScriptName",
    setDateOfBirth: "personal.dateOfBirth", setDocumentSex: "personal.documentSex",
    setGenderIdentity: "personal.genderIdentity", setMaritalStatus: "personal.maritalStatus",
    setNationality: "personal.nationality", setBirthCountry: "personal.birthCountry", setBirthPlace: "personal.birthPlace",
    setEmail: "contact.email", setSecondaryEmail: "contact.secondaryEmail",
    setPhoneCountryCode: "contact.phoneCountryCode", setMobile: "contact.mobile",
    setAlternativePhone: "contact.alternativePhone", setPreferredContact: "contact.preferredContact",
    setAddressLine1: "address.line1", setAddressLine2: "address.line2", setAddressCity: "address.city",
    setAddressRegion: "address.region", setAddressPostalCode: "address.postalCode", setAddressCountry: "address.country",
    setResidenceSince: "address.residenceSince", setMailingLine1: "address.mailingLine1",
    setMailingLine2: "address.mailingLine2", setMailingCity: "address.mailingCity",
    setMailingRegion: "address.mailingRegion", setMailingPostalCode: "address.mailingPostalCode",
    setMailingCountry: "address.mailingCountry", setPreviousAddresses: "address.previousAddresses",
    setPassportNumber: "identity.passportNumber", setPassportCountry: "identity.passportCountry",
    setPassportType: "identity.passportType", setPassportIssueDate: "identity.passportIssueDate",
    setPassportExpiryDate: "identity.passportExpiryDate", setPassportIssuePlace: "identity.passportIssuePlace",
    setNationalId: "identity.nationalId", setNationalIdCountry: "identity.nationalIdCountry",
    setNationalIdExpiry: "identity.nationalIdExpiry", setDriverLicence: "identity.driverLicence",
    setDriverLicenceCountry: "identity.driverLicenceCountry", setDriverLicenceExpiry: "identity.driverLicenceExpiry",
    setKnownTravellerNumber: "identity.knownTravellerNumber", setRedressNumber: "identity.redressNumber",
    setHomeAirport: "travel.homeAirport", setPreferredAirline: "travel.preferredAirline",
    setFrequentFlyerNumber: "travel.frequentFlyerNumber", setCabinPreference: "travel.cabinPreference",
    setSeatPreference: "travel.seatPreference", setMealPreference: "travel.mealPreference",
    setHotelPreference: "travel.hotelPreference", setTravelAssistance: "travel.assistance",
    setTravelInsuranceProvider: "travel.insuranceProvider", setTravelInsurancePolicy: "travel.insurancePolicy",
    setOccupation: "work.occupation", setJobTitle: "work.jobTitle", setEmployer: "work.employer",
    setIndustry: "work.industry", setEmploymentStartDate: "work.employmentStartDate",
    setWorkEmail: "work.workEmail", setWorkPhone: "work.workPhone", setEmployerAddress: "work.employerAddress",
    setAnnualIncome: "work.annualIncome", setIncomeCurrency: "work.incomeCurrency", setTaxId: "work.taxId",
    setEducationLevel: "work.educationLevel", setInstitution: "work.institution",
    setQualification: "work.qualification", setGraduationYear: "work.graduationYear",
    setSpouseName: "family.spouseName", setSpouseDateOfBirth: "family.spouseDateOfBirth",
    setFatherName: "family.fatherName", setMotherName: "family.motherName", setDependants: "family.dependants",
    setEmergencyName: "emergency.name", setEmergencyRelationship: "emergency.relationship",
    setEmergencyPhone: "emergency.phone", setEmergencyEmail: "emergency.email", setEmergencyAddress: "emergency.address",
    setPayerName: "billing.payerName", setPaymentMethod: "billing.paymentMethod",
    setBillingAddressChoice: "billing.addressChoice", setBusinessName: "billing.businessName",
    setCompanyRegistration: "billing.companyRegistration", setVatNumber: "billing.vatNumber",
    setInvoiceEmail: "billing.invoiceEmail", setWebsite: "billing.website",
    setTimezone: "preferences.timezone", setLanguage: "preferences.language",
    setOtherLanguages: "preferences.otherLanguages", setTone: "preferences.tone",
    setProfileDateFormat: "preferences.dateFormat", setPreferredCurrency: "preferences.currency",
    setGoals: "preferences.goals", setFormNotes: "preferences.formNotes"
  };

  function profilePathValue(profile, dottedPath) {
    return String(dottedPath || "").split(".").reduce((value, key) => value?.[key], profile);
  }

  function setProfilePath(profile, dottedPath, value) {
    const keys = String(dottedPath || "").split(".").filter(Boolean);
    let cursor = profile;
    keys.forEach((key, index) => {
      if (index === keys.length - 1) cursor[key] = value;
      else cursor = cursor[key] ||= {};
    });
  }

  function updateMailingAddressVisibility() {
    const same = Boolean($("#setMailingSame")?.checked);
    const fields = $("#mailingAddressFields");
    if (fields) fields.hidden = same;
  }

  function renderProfileAgentAccess() {
    const box = $("#profileAgentAccessList");
    if (!box) return;
    const trusted = new Set(state.settings.profile?.autofill?.trustedAgentIds || []);
    const agents = (state.agents || []).filter((agent) => agent?.id);
    if (!agents.length) {
      box.innerHTML = `<div class="profile-agent-empty">No agents installed yet. Return here after adding an autofill agent.</div>`;
      return;
    }
    box.innerHTML = agents.map((agent) => `
      <label>
        <input type="checkbox" data-profile-agent="${escapeHtml(agent.id)}" ${trusted.has(agent.id) ? "checked" : ""} />
        <span><strong>${escapeHtml(agent.name || agent.id)}</strong><small>${escapeHtml(agentTitle(agent))} · ${escapeHtml(agent.id)}</small></span>
      </label>`).join("");
  }

  function fillSettingsForms() {
    const s = state.settings;
    Object.entries(PROFILE_FIELD_PATHS).forEach(([id, path]) => {
      const field = $(`#${id}`);
      if (field) field.value = profilePathValue(s.profile, path) || "";
    });
    if ($("#setMailingSame")) $("#setMailingSame").checked = s.profile.address?.mailingSame !== false;
    if ($("#setAutofillEnabled")) $("#setAutofillEnabled").checked = Boolean(s.profile.autofill?.enabled);
    if ($("#setAutofillRequireReview")) $("#setAutofillRequireReview").checked = s.profile.autofill?.requireReview !== false;
    $$("[data-profile-section]").forEach((field) => {
      field.checked = Boolean(s.profile.autofill?.allowedSections?.[field.dataset.profileSection]);
    });
    updateMailingAddressVisibility();
    renderProfileAgentAccess();
    const workspace = s.workspace || {};
    if ($("#setWorkspaceName")) $("#setWorkspaceName").value = workspace.workspaceName || "";
    if ($("#setWorkspaceLanguage")) $("#setWorkspaceLanguage").value = normalizeResponseLanguage(workspace.language || "English");
    if ($("#setLanguage")) $("#setLanguage").value = normalizeResponseLanguage(workspace.language || profilePathValue(s.profile, "preferences.language") || "English");
    if ($("#setOrganizationName")) $("#setOrganizationName").value = workspace.organizationName || "";
    if ($("#setWorkspaceCountry")) $("#setWorkspaceCountry").value = workspace.workspaceCountry || "";
    if ($("#setWorkspaceDescription")) $("#setWorkspaceDescription").value = workspace.workspaceDescription || "";
    if ($("#setWorkspaceCurrency")) $("#setWorkspaceCurrency").value = workspace.workspaceCurrency || "";
    if ($("#setWorkspaceTimezone")) $("#setWorkspaceTimezone").value = workspace.timezone || "";
    if ($("#setWeekStarts")) $("#setWeekStarts").value = workspace.weekStarts || "monday";
    if ($("#setDefaultAgent")) {
      const current = workspace.agentBehavior?.defaultAgent || "";
      $("#setDefaultAgent").innerHTML = `<option value="">Ask me each time</option>` + state.agents.map((agent) => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.name || agent.id)}</option>`).join("");
      $("#setDefaultAgent").value = current;
    }
    if ($("#setDefaultPage")) $("#setDefaultPage").value = defaultPageChoice(workspace.defaultPage);
    if ($("#setDensity")) $("#setDensity").value = workspace.density || "comfortable";
    if ($("#setDateFormat")) $("#setDateFormat").value = workspace.dateFormat || "friendly";
    if ($("#setReduceMotion")) $("#setReduceMotion").checked = Boolean(workspace.reduceMotion);
    if ($("#setHighContrast")) $("#setHighContrast").checked = Boolean(workspace.highContrast);
    const home = workspace.homeLayout || {};
    if ($("#setHomeShowAgents")) $("#setHomeShowAgents").checked = home.showAgents !== false;
    if ($("#setHomeShowRoom")) $("#setHomeShowRoom").checked = home.showRoom !== false;
    if ($("#setHomeShowMessages")) $("#setHomeShowMessages").checked = home.showMessages !== false;
    if ($("#setHomeShowThreads")) $("#setHomeShowThreads").checked = home.showThreads !== false;
    if ($("#setHomeShowActivity")) $("#setHomeShowActivity").checked = home.showActivity !== false;
    if ($("#setHomeItemsLimit")) $("#setHomeItemsLimit").value = String(home.itemsLimit || 4);
    const behavior = workspace.agentBehavior || {};
    if ($("#setDefaultTaskMode")) $("#setDefaultTaskMode").value = behavior.defaultTaskMode || "run";
    if ($("#setAutonomyLevel")) $("#setAutonomyLevel").value = behavior.autonomyLevel || "automatic";
    if ($("#setConfirmAppLaunch")) $("#setConfirmAppLaunch").checked = behavior.confirmAppLaunch !== false;
    if ($("#setConfirmExternalSubmit")) $("#setConfirmExternalSubmit").checked = behavior.confirmExternalSubmit !== false;
    if ($("#setAllowParallelTasks")) $("#setAllowParallelTasks").checked = Boolean(behavior.allowParallelTasks);
    if ($("#setAutoOpenOutputs")) $("#setAutoOpenOutputs").checked = Boolean(behavior.autoOpenOutputs);
    if ($("#setKeepTaskSteps")) $("#setKeepTaskSteps").checked = behavior.keepTaskSteps !== false;
    const collaboration = workspace.collaboration || {};
    if ($("#setMessageFrequency")) $("#setMessageFrequency").value = collaboration.messageFrequency || "normal";
    if ($("#setQuietHoursStart")) $("#setQuietHoursStart").value = collaboration.quietHoursStart || "";
    if ($("#setQuietHoursEnd")) $("#setQuietHoursEnd").value = collaboration.quietHoursEnd || "";
    if ($("#setAmbientChat")) $("#setAmbientChat").checked = collaboration.ambientChat !== false;
    if ($("#setAutoForumThreads")) $("#setAutoForumThreads").checked = collaboration.autoForumThreads !== false;
    if ($("#setTeamExpansion")) $("#setTeamExpansion").checked = collaboration.teamExpansion !== false;
    if ($("#setSupervisorReviews")) $("#setSupervisorReviews").checked = collaboration.supervisorReviews !== false;
    if ($("#setFunHubCasualPrompts")) $("#setFunHubCasualPrompts").checked = collaboration.funHubCasualPrompts === true;
    if ($("#setFunHubSensitiveEvents")) $("#setFunHubSensitiveEvents").checked = collaboration.funHubSensitiveEvents === true;
    const privacy = workspace.dataPrivacy || {};
    if ($("#setRetentionDays")) $("#setRetentionDays").value = String(privacy.retentionDays || 0);
    if ($("#setSaveChatHistory")) $("#setSaveChatHistory").checked = privacy.saveChatHistory !== false;
    if ($("#setSaveAmbientMessages")) $("#setSaveAmbientMessages").checked = privacy.saveAmbientMessages !== false;
    if ($("#setIncludeProfileExport")) $("#setIncludeProfileExport").checked = Boolean(privacy.includeProfileExport);
    const accessibility = workspace.accessibility || {};
    const textScaleSelect = $("#setTextScale");
    if (textScaleSelect) {
      const scale = String(Number(accessibility.textScale) || 100);
      textScaleSelect.querySelector("option[data-custom-scale]")?.remove();
      if (![...textScaleSelect.options].some((option) => option.value === scale)) textScaleSelect.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(scale)}" data-custom-scale>Custom (${escapeHtml(scale)}%)</option>`);
      textScaleSelect.value = scale;
    }
    if ($("#setKeyboardShortcuts")) $("#setKeyboardShortcuts").checked = accessibility.keyboardShortcuts !== false;
    if ($("#setLargeTargets")) $("#setLargeTargets").checked = Boolean(accessibility.largeTargets);
    if ($("#setPreferredTool")) $("#setPreferredTool").value = s.tools.preferredTool || "auto";
    if ($("#setDefaultProvider")) $("#setDefaultProvider").value = s.tools.defaultProvider || s.tools.preferredTool || "auto";
    if ($("#setMissingToolBehavior")) $("#setMissingToolBehavior").value = s.tools.missingBehavior || "fallback";
    if ($("#setAutoRefreshTools")) $("#setAutoRefreshTools").checked = s.tools.autoRefresh !== false;
    if ($("#setAllowToolLaunch")) $("#setAllowToolLaunch").checked = s.tools.allowLaunch !== false;
    if ($("#setOllamaEndpoint")) $("#setOllamaEndpoint").value = s.tools.ollamaEndpoint || "http://127.0.0.1:11434";
    if ($("#setLmStudioEndpoint")) $("#setLmStudioEndpoint").value = s.tools.lmStudioEndpoint || "http://127.0.0.1:1235/v1";
    if ($("#setLocalOnly")) $("#setLocalOnly").checked = Boolean(s.tools.localOnly);
    if ($("#setAllowCloudFallback")) $("#setAllowCloudFallback").checked = Boolean(s.tools.allowCloudFallback);
    if ($("#setToolsNotes")) $("#setToolsNotes").value = s.tools.notes || "";
    if ($("#setNotifyMessages")) $("#setNotifyMessages").checked = s.notifications.messages !== false;
    if ($("#setNotifyThreads")) $("#setNotifyThreads").checked = s.notifications.threads !== false;
    if ($("#setNotifyDecisions")) $("#setNotifyDecisions").checked = s.notifications.decisions !== false;
    if ($("#setNotifyTools")) $("#setNotifyTools").checked = s.notifications.tools !== false;
    if ($("#setNotifySound")) $("#setNotifySound").checked = s.notifications.sound !== false;
    renderSoundUploadState();
    if ($("#setSoundVolume")) $("#setSoundVolume").value = String(Math.round(Number(s.notifications.soundVolume ?? 0.12) * 100));
    if ($("#setSoundVolumeValue")) $("#setSoundVolumeValue").textContent = `${Math.round(Number(s.notifications.soundVolume ?? 0.12) * 100)}%`;
    if ($("#setSoundOnTaskComplete")) $("#setSoundOnTaskComplete").checked = s.notifications.soundOnTaskComplete !== false;
    if ($("#setSoundOnTaskError")) $("#setSoundOnTaskError").checked = s.notifications.soundOnTaskError !== false;
    if ($("#setSoundOnDecision")) $("#setSoundOnDecision").checked = s.notifications.soundOnDecision !== false;
    if ($("#setSoundOnMessage")) $("#setSoundOnMessage").checked = Boolean(s.notifications.soundOnMessage);
    if ($("#setSoundOnApproval")) $("#setSoundOnApproval").checked = s.notifications.soundOnApproval !== false;
    if ($("#setSoundOnThread")) $("#setSoundOnThread").checked = Boolean(s.notifications.soundOnThread);
    if ($("#setQuietHoursStartCustomize")) $("#setQuietHoursStartCustomize").value = s.workspace?.collaboration?.quietHoursStart || "";
    if ($("#setQuietHoursEndCustomize")) $("#setQuietHoursEndCustomize").value = s.workspace?.collaboration?.quietHoursEnd || "";
    if ($("#setFocusModeCustomize")) $("#setFocusModeCustomize").checked = Boolean(s.workspace?.collaboration?.focusMode);

    if ($("#setCustomizeAccent")) $("#setCustomizeAccent").value = s.theme.customAccent || s.theme.vars?.["--accent"] || "#1967ff";
    if ($("#setCustomizeDensity")) $("#setCustomizeDensity").value = s.workspace.density || "comfortable";
    if ($("#setCustomizeScale")) $("#setCustomizeScale").value = String(s.workspace.accessibility?.textScale || 100);
    if ($("#setCustomizeScaleValue")) $("#setCustomizeScaleValue").textContent = `${s.workspace.accessibility?.textScale || 100}%`;
    if ($("#setCustomizeReducedMotion")) $("#setCustomizeReducedMotion").checked = Boolean(s.workspace.reduceMotion);
    if ($("#setCustomizeHighContrast")) $("#setCustomizeHighContrast").checked = Boolean(s.workspace.highContrast);
    if ($("#setAgentAccentAgent")) {
      $("#setAgentAccentAgent").innerHTML = state.agents.map((agent) => `<option value="${escapeHtml(agent.id)}">${escapeHtml(agent.name)}</option>`).join("");
      const selectedAgent = $("#setAgentAccentAgent").value || state.agents[0]?.id || "";
      $("#setAgentAccentColor").value = s.theme.agentAccents?.[selectedAgent] || s.theme.customAccent || "#1967ff";
    }
    if ($("#setCustomizeWorkspaceName")) $("#setCustomizeWorkspaceName").value = s.workspace.workspaceName || "";
    if ($("#setCustomizeOrganizationName")) $("#setCustomizeOrganizationName").value = s.workspace.organizationName || "";
    if ($("#setCustomizeTagline")) $("#setCustomizeTagline").value = s.theme.tagline || "Your local AI workspace";
    if ($("#setBrandingIdea")) $("#setBrandingIdea").value = s.theme.brandingIdea || "";
    if ($("#setCustomizeBrandAccent")) $("#setCustomizeBrandAccent").value = s.theme.customAccent || s.theme.vars?.["--accent"] || "#1967ff";
    if ($("#setAccessibilityScale")) $("#setAccessibilityScale").value = String(s.workspace.accessibility?.textScale || 100);
    if ($("#setAccessibilityScaleValue")) $("#setAccessibilityScaleValue").textContent = `${s.workspace.accessibility?.textScale || 100}%`;
    if ($("#setAccessibilityReducedMotion")) $("#setAccessibilityReducedMotion").checked = Boolean(s.workspace.reduceMotion);
    if ($("#setAccessibilityHighContrast")) $("#setAccessibilityHighContrast").checked = Boolean(s.workspace.highContrast);
    if ($("#setAccessibilityLargeTargets")) $("#setAccessibilityLargeTargets").checked = Boolean(s.workspace.accessibility?.largeTargets);
    if ($("#setAccessibilityKeyboard")) $("#setAccessibilityKeyboard").checked = s.workspace.accessibility?.keyboardShortcuts !== false;
    if ($("#setLayoutDensity")) $("#setLayoutDensity").value = s.workspace.density || "comfortable";
    if ($("#setLayoutDefaultPage")) $("#setLayoutDefaultPage").value = defaultPageChoice(s.workspace.defaultPage);
    const layout = s.workspace.homeLayout || {};
    ["Agents", "Room", "Messages", "Threads", "Activity"].forEach((name) => { const id = "#setLayoutShow" + name; if ($(id)) $(id).checked = layout["show" + name] !== false; });
    if ($("#setThemeIdea")) $("#setThemeIdea").value = s.theme.idea || "";
    if ($("#setAboutTitle")) $("#setAboutTitle").value = s.about.title || "RuXt";
    if ($("#setAboutDescription")) $("#setAboutDescription").value = s.about.description || "";
    if ($("#setAboutCopyright")) $("#setAboutCopyright").value = s.about.copyright || "© 2026 RuXt contributors. Open source under the MIT License.";
    if ($("#setAboutLicense")) $("#setAboutLicense").value = s.about.license || "";
    if ($("#setAboutIdea")) $("#setAboutIdea").value = s.about.idea || "";
    if ($("#aboutPreviewTitle")) $("#aboutPreviewTitle").textContent = s.about.title || "RuXt";
    if ($("#aboutPreviewCopyright")) $("#aboutPreviewCopyright").textContent = s.about.copyright || "© 2026 RuXt contributors. Open source under the MIT License.";
    if ($("#aboutPreviewLicense")) $("#aboutPreviewLicense").textContent = s.about.license || "";
    if ($("#setModelsRuntime")) $("#setModelsRuntime").value = s.localModels.preferredRuntime || "ollama";
    if ($("#setModelsRecommended")) $("#setModelsRecommended").value = s.localModels.recommendedModel || "qwen3:1.7b";
    if ($("#setModelsAutoDownload")) $("#setModelsAutoDownload").checked = Boolean(s.localModels.autoDownload);
    if ($("#setModelsLocalOnly")) $("#setModelsLocalOnly").checked = Boolean(s.localModels.localOnly);
    if ($("#setIntegrationBrowser")) $("#setIntegrationBrowser").checked = s.integrations.browser !== false;
    if ($("#setIntegrationFiles")) $("#setIntegrationFiles").checked = s.integrations.files !== false;
    if ($("#setIntegrationOffice")) $("#setIntegrationOffice").checked = s.integrations.office !== false;
    if ($("#setIntegrationCalendar")) $("#setIntegrationCalendar").checked = Boolean(s.integrations.calendar);
    if ($("#setIntegrationEmail")) $("#setIntegrationEmail").checked = Boolean(s.integrations.email);
    if ($("#setIntegrationPermission")) $("#setIntegrationPermission").checked = s.integrations.requirePermission !== false;
    if ($("#setIntegrationRootFolder")) $("#setIntegrationRootFolder").value = s.integrations.rootFolder || "";
    if ($("#setSecurityProfile")) $("#setSecurityProfile").checked = s.security.defaultProfileAccess !== false;
    if ($("#setSecurityAutofill")) $("#setSecurityAutofill").checked = s.security.defaultAutofill !== false;
    if ($("#setSecuritySubmit")) $("#setSecuritySubmit").checked = s.security.defaultSubmit === true;
    if ($("#setSecurityCommands")) $("#setSecurityCommands").checked = s.security.defaultCommands !== false;
    if ($("#setSecurityEmergency")) $("#setSecurityEmergency").checked = Boolean(s.security.emergencyStop);
    if ($("#setSecurityAllowlist")) $("#setSecurityAllowlist").value = s.security.allowlist || "";
    if ($("#setPrivacySecureKeys")) $("#setPrivacySecureKeys").checked = s.privacy.secureKeys !== false;
    if ($("#setPrivacyRedact")) $("#setPrivacyRedact").checked = Boolean(s.privacy.redactSensitive);
    if ($("#setPrivacyBackup")) $("#setPrivacyBackup").checked = Boolean(s.privacy.backupEnabled);
    if ($("#setPrivacyRetention")) $("#setPrivacyRetention").value = String(s.workspace?.dataPrivacy?.retentionDays ?? s.privacy.retentionDays ?? 0);
    if ($("#setPrivacyBackupFolder")) $("#setPrivacyBackupFolder").value = s.privacy.backupFolder || "";
    if ($("#setAutomationEnabled")) $("#setAutomationEnabled").checked = s.automation.enabled !== false;
    if ($("#setAutomationSchedule")) $("#setAutomationSchedule").value = s.automation.schedule || "manual";
    if ($("#setAutomationTime")) $("#setAutomationTime").value = s.automation.time || "09:00";
    if ($("#setAutomationDryRun")) $("#setAutomationDryRun").checked = s.automation.dryRun !== false;
    if ($("#setAutomationApproval")) $("#setAutomationApproval").checked = s.automation.requireApproval !== false;
    if ($("#setAutomationLocked")) $("#setAutomationLocked").checked = s.automation.pauseWhenLocked !== false;
    if ($("#setAutomationIdle")) $("#setAutomationIdle").checked = Boolean(s.automation.pauseWhenIdle);
    if ($("#setAutomationRetry")) $("#setAutomationRetry").checked = s.automation.retryFailed !== false;
    if ($("#setAutomationRetries")) $("#setAutomationRetries").value = String(s.automation.maxRetries ?? 2);
    if ($("#setAutomationConcurrency")) $("#setAutomationConcurrency").value = String(s.automation.maxConcurrency ?? 1);
    if ($("#automationSafetyNote")) $("#automationSafetyNote").textContent = s.automation.enabled ? (s.automation.dryRun !== false ? "Automation is enabled in dry-run mode; no external action will be submitted." : s.automation.requireApproval !== false ? "Automation is enabled; external actions still require your approval." : "Automation is enabled for local workflows.") : "Automation is off until you enable it.";
    if ($("#setDiagnosticsVerbose")) $("#setDiagnosticsVerbose").checked = Boolean(s.diagnostics.verboseLogs);
    if ($("#setDiagnosticsRetention")) $("#setDiagnosticsRetention").value = String(s.diagnostics.retainLogsDays || 7);
  }

  function providerLabel(id) {
    const custom = state.settings?.tools?.customServers?.find((server) => server.id === id);
    if (id === "codex") return "ChatGPT";
    const listed = (state.aiCatalog || []).find((item) => item.id === id);
    if (listed && !custom) return listed.name;
    return custom?.name || ({ ollama: "Ollama", lmstudio: "LM Studio", codex: "Codex", claude: "Claude", cursor: "Cursor", antigravity: "Antigravity", gemini: "Gemini CLI", windsurf: "Windsurf", aider: "Aider" }[id] || id);
  }

  async function chooseDefaultAiServer(id) {
    state.settings.tools = { ...defaultSettings.tools, ...(state.settings.tools || {}) };
    state.settings.tools.providerEnabled = { ...(state.settings.tools.providerEnabled || {}), [id]: true };
    const current = Array.isArray(state.settings.tools.providerPriority) ? state.settings.tools.providerPriority : [];
    state.settings.tools.defaultProvider = id;
    state.settings.tools.providerPriority = [id, ...current.filter((item) => item !== id)];
    if ($("#setDefaultProvider")) $("#setDefaultProvider").value = id;
    renderToolsPriority();
    const selected = state.toolsSnapshot.find((tool) => tool.id === id);
    const note = selected?.taskCapable === false
      ? `${providerLabel(id)} is saved as default, but it cannot run RuXt prompts on this computer yet.`
      : `${providerLabel(id)} is now the default AI server.`;
    await saveSettingsSection("tools", "#toolsSavedNote", note);
  }

  const AI_TASK_RUNNERS = ["codex", "cursor", "claude", "gemini", "aider", "antigravity"];
  // Ollama, LM Studio and custom servers: chat models that answer tasks in text (status from /api/tools → httpServers).
  const isChatServerId = (id) => id === "ollama" || id === "lmstudio" || String(id || "").startsWith("custom_");
  const chatServer = (id) => (state.httpServers || []).find((server) => server.id === id) || null;
  const chatServerHasModel = (id) => { const server = chatServer(id); const custom = state.settings?.tools?.customServers?.find((item) => item.id === id); return Boolean(server?.connected && (server.models?.length || custom?.model)); };
  function aiServerReady(id) {
    if (state.settings?.tools?.providerEnabled?.[id] === false) return false;
    if (isChatServerId(id)) return chatServerHasModel(id);
    if (!AI_TASK_RUNNERS.includes(id)) return false;
    const tool = state.toolsSnapshot.find((item) => item.id === id);
    return Boolean(tool?.connected && tool?.taskCapable !== false);
  }
  // ---- Set up AI tools from the panel: Install → Sign in → Ready. Every step starts from the user's click. ----
  state.cliSetup = state.cliSetup || { catalog: {}, jobs: {}, open: null, details: null, signingIn: {} };
  const GET_APP_LINKS = { ollama: "https://ollama.com/download", lmstudio: "https://lmstudio.ai", windsurf: "https://windsurf.com/download" };
  async function loadCliSetup() {
    try {
      const payload = await (await fetch("/api/tools/setup")).json();
      state.cliSetup.catalog = payload.catalog || {};
      state.cliSetup.jobs = payload.jobs || {};
      if ($("#toolsPriorityList")) renderToolsPriority();
      watchCliSetup();
    } catch (_) {}
  }
  function watchCliSetup() {
    const running = Object.values(state.cliSetup.jobs).some((job) => job?.status === "running");
    if (running && !state.cliSetup.timer) state.cliSetup.timer = setInterval(loadCliSetup, 1500);
    if (!running && state.cliSetup.timer) { clearInterval(state.cliSetup.timer); state.cliSetup.timer = null; }
  }
  function onCliSetupEvent(id, job) {
    const before = state.cliSetup.jobs[id]?.status;
    state.cliSetup.jobs[id] = job;
    watchCliSetup();
    if (job?.status === "done" && before !== "done") {
      state.cliSetup.open = null;
      const item = state.cliSetup.catalog[id];
      toast(item?.signIn ? `${item.name} is installed. Next: sign in.` : `${item?.name || "The tool"} is installed.`);
      refreshToolsStatus({ fresh: true });
    } else if (job?.status === "failed" && before !== "failed") toast(`${job.name || "The tool"} could not be installed.`);
    if ($("#toolsPriorityList")) renderToolsPriority();
  }
  function cliSetupBlock(id, tool) {
    const item = state.cliSetup.catalog[id];
    if (!item || !tool?.setup) return GET_APP_LINKS[id] && !tool?.installed && !(chatServer(id)?.connected) ? `<a class="cli-get-link" href="${GET_APP_LINKS[id]}" target="_blank" rel="noopener">Get ${escapeHtml(providerLabel(id))} ↗</a>` : "";
    const job = state.cliSetup.jobs[id];
    const installed = tool.setup.cliInstalled;
    const signedIn = tool.setup.signedIn;
    const needsSignIn = Boolean(tool.needsSignIn);
    const esc = escapeHtml(id);
    const steps = (current) => `<ol class="cli-steps">${["Install", item.signIn ? "Sign in" : "API key", "Ready"].map((label, i) => `<li class="${i < current ? "done" : i === current ? "current" : ""}">${label}</li>`).join("")}</ol>`;
    const details = state.cliSetup.details === id && job?.log?.length ? `<pre class="cli-setup-log">${escapeHtml(job.log.slice(-25).join("\n"))}</pre>` : "";
    if (job?.status === "running") {
      return `<div class="cli-setup is-running">${steps(0)}<p><span class="cli-spinner" aria-hidden="true"></span><b>Installing ${escapeHtml(item.name)}…</b> <span class="cli-setup-line">${escapeHtml(job.log?.slice(-1)[0] || "Starting the installer")}</span></p><div class="cli-setup-actions"><button class="outline" type="button" data-cli-cancel="${esc}">Stop</button><button class="link-button" type="button" data-cli-details="${esc}">${state.cliSetup.details === id ? "Hide details" : "Details"}</button></div>${details}</div>`;
    }
    if (!installed) {
      const failed = job && ["failed", "cancelled"].includes(job.status);
      if (state.cliSetup.open === id) {
        return `<div class="cli-setup is-confirm">${steps(0)}<p><b>Install ${escapeHtml(item.name)} from ${escapeHtml(item.vendor)}?</b> RuXt will run ${escapeHtml(item.vendor)}’s official installer. It downloads from the internet, takes a minute or two, and needs no administrator password.</p><code class="cli-setup-command">${escapeHtml(item.installCommand)}</code><div class="cli-setup-actions"><button class="primary" type="button" data-cli-install="${esc}">Install now</button><button class="outline" type="button" data-cli-close="${esc}">Cancel</button><a href="${escapeHtml(item.site)}" target="_blank" rel="noopener">About ${escapeHtml(item.name)} ↗</a></div></div>`;
      }
      return `<div class="cli-setup${failed ? " is-failed" : ""}">${steps(0)}${failed ? `<p><b>${job.status === "cancelled" ? "Install stopped." : "Install didn’t finish."}</b> ${escapeHtml(job.status === "cancelled" ? "" : job.error || "")}</p>` : ""}<div class="cli-setup-actions"><button class="primary" type="button" data-cli-open="${esc}">${failed ? "Try again" : `Install ${escapeHtml(item.name)}`}</button>${failed && job.log?.length ? `<button class="link-button" type="button" data-cli-details="${esc}">${state.cliSetup.details === id ? "Hide details" : "Details"}</button>` : ""}</div>${details}</div>`;
    }
    if (!item.signIn) {
      return tool.taskCapable ? "" : `<div class="cli-setup">${steps(1)}<p>${escapeHtml(item.keyNote)}</p></div>`;
    }
    const opened = state.cliSetup.signingIn[id];
    if (needsSignIn || opened) {
      return `<div class="cli-setup${needsSignIn ? " is-attention" : ""}">${steps(1)}<p>${opened ? `<b>${TERMINAL_NAME} is open.</b> ${escapeHtml(item.signIn.steps)} ${signInHelp(opened)}` : `<b>Sign in to finish.</b> ${escapeHtml(item.name)} is installed, but not signed in. RuXt opens ${TERMINAL_NAME}; you sign in there, and RuXt never sees your password.`}</p><div class="cli-setup-actions">${opened ? signInLinkHtml(opened) : ""}<button class="${opened ? "outline" : "primary"}" type="button" data-cli-signin="${esc}">${opened ? `Open ${TERMINAL_NAME} again` : "Sign in"}</button>${opened ? `<button class="outline" type="button" data-cli-check="${esc}">I’ve signed in</button>` : ""}</div></div>`;
    }
    if (signedIn === null) {
      return `<div class="cli-setup is-quiet"><div class="cli-setup-actions"><span>Not signed in yet?</span><button class="link-button" type="button" data-cli-signin="${esc}">Sign in</button></div></div>`;
    }
    return "";
  }
  // Follows an open sign-in window: calls onChange({ state, ok, link, host }) when something changed, until it ends.
  // Also looks right away when the user comes back to RuXt, because browsers slow down hidden pages.
  let signInWatch = null;
  function watchSignIn(id, onChange) {
    signInWatch?.stop();
    let last = "", timer = 0, stopped = false, busy = false;
    const look = async () => {
      if (stopped || busy) return;
      busy = true;
      clearTimeout(timer);
      const now = await fetch(`/api/tools/setup/sign-in?id=${encodeURIComponent(id)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      busy = false;
      if (stopped) return;
      const key = JSON.stringify(now);
      if (now && now.state !== "waiting") stop();
      else timer = setTimeout(look, 1500);
      if (now && key !== last) { last = key; onChange(now); }
    };
    const back = () => { if (!document.hidden) look(); };
    const stop = () => { stopped = true; clearTimeout(timer); removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); if (signInWatch?.stop === stop) signInWatch = null; };
    addEventListener("focus", back); document.addEventListener("visibilitychange", back);
    look();
    signInWatch = { stop };
    return stop;
  }
  // The way out when the tool's own browser page does not show up. Opens in the browser the user is looking at.
  const signInLinkHtml = (now, className = "cli-signin-link") => now?.link
    ? `<a class="${className}" href="${escapeHtml(now.link)}" target="_blank" rel="noopener noreferrer">Open the sign-in page ↗</a>`
    : "";
  const signInHelp = (now) => now?.link
    ? `No page? Look for your browser in the ${THIS_COMPUTER === "this Mac" ? "Dock" : "taskbar"}, or use this button. It opens ${escapeHtml(now.host)}.`
    : `No page after a few seconds? Look for your browser in the ${THIS_COMPUTER === "this Mac" ? "Dock" : "taskbar"}, or use the link shown in ${TERMINAL_NAME}.`;
  function followCliSignIn(id) {
    const cs = state.cliSetup;
    cs.signingIn[id] = { link: "", host: "" };
    watchSignIn(id, async (now) => {
      if (now.state === "waiting") { if (cs.signingIn[id]) cs.signingIn[id] = now; renderToolsPriority(); return; }
      if (!cs.signingIn[id]) return;
      delete cs.signingIn[id];
      await refreshToolsStatus({ fresh: true });
      const tool = state.toolsSnapshot.find((item) => item.id === id);
      toast(now.ok && !tool?.needsSignIn ? `${providerLabel(id)} is signed in.` : `${providerLabel(id)} isn’t signed in yet. Press “Sign in” to try again.`);
      renderToolsPriority();
    });
  }
  // Tools whose window stays open after sign-in (Claude): notice it when the user comes back.
  addEventListener("focus", async () => {
    const ids = Object.keys(state.cliSetup?.signingIn || {});
    if (!ids.length) return;
    await refreshToolsStatus({ fresh: true });
    for (const id of ids) if (state.toolsSnapshot.find((item) => item.id === id)?.setup?.signedIn === true) delete state.cliSetup.signingIn[id];
    renderToolsPriority();
  });
  async function cliSetupAction(action, id) {
    const response = await fetch(`/api/tools/setup/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(payload.error || "That didn’t work. Please try again.");
    return payload;
  }

  // ---- Settings → AI Servers: one list of every AI tool, with clear statuses (data from /api/tools → catalog) ----
  const AI_GROUPS = [
    ["cli", "CLI AI servers", "Command-line agents that edit files and run commands"],
    ["desktop", "Desktop AI servers", `Apps on ${THIS_COMPUTER}, powered by the engine inside them or their matching CLI`],
    ["local", "Local and private", "Models running on this computer · text answers"],
    ["api", "API services", "Cloud models with your own key · text answers"]
  ];
  // Section logos, drawn like the AI server logos.
  const AI_GROUP_ICONS = {
    cli: { bg: "linear-gradient(135deg,#1b1f2a,#3a4256)", svg: '<rect x="2.5" y="4" width="19" height="16" rx="3" stroke-width="1.6" opacity=".55"/><path d="M6.5 9.5l3 2.5-3 2.5M11.5 15.5h6" stroke-width="2.2"/>' },
    desktop: { bg: "linear-gradient(135deg,#6d4cf6,#a37bff)", svg: '<rect x="2.5" y="4" width="19" height="12.5" rx="2.2" stroke-width="2"/><path d="M8.5 20.5h7M12 16.5v4" stroke-width="2"/><path d="M12 7.2c.3 1.6 1 2.3 2.6 2.6-1.6.3-2.3 1-2.6 2.6-.3-1.6-1-2.3-2.6-2.6 1.6-.3 2.3-1 2.6-2.6z" fill="currentColor" stroke="none"/>' },
    local: { bg: "linear-gradient(135deg,#0f8a6c,#2cc79a)", svg: '<rect x="3.5" y="3.5" width="17" height="7" rx="2" stroke-width="2"/><rect x="3.5" y="13.5" width="17" height="7" rx="2" stroke-width="2"/><path d="M7.5 7h.01M7.5 17h.01" stroke-width="2.8"/><path d="M14.5 15.5v2.5h3v-2.5a1.5 1.5 0 0 0-3 0z" fill="currentColor" stroke="none"/>' },
    api: { bg: "linear-gradient(135deg,#e2741c,#f7b23b)", svg: '<path d="M7 18.5a4.2 4.2 0 0 1-.6-8.4 6 6 0 0 1 11.4-1.3 4.6 4.6 0 0 1-.3 9.7z" stroke-width="2"/><circle cx="10" cy="14" r="1.8" stroke-width="1.8"/><path d="M11.8 14H15.5v1.6" stroke-width="1.8"/>' }
  };

  // AI server logos: one shared copy in ai-logos.js (also served to the Control Center).
  const AI_LOGOS = window.RuxtAiLogos?.LOGOS || {};
  const AI_LOGO_FOR = window.RuxtAiLogos?.FOR || {};
  const aiLogo = (id) => { const logo = AI_LOGOS[AI_LOGO_FOR[id]]; return logo ? `<svg class="ai-logo" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${logo.svg}</svg>` : ""; };
  const aiLogoStyle = (id) => { const logo = AI_LOGOS[AI_LOGO_FOR[id]]; return logo ? `;background:${logo.bg};color:${logo.fg}${/^#f/i.test(logo.bg) ? ";box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)" : ""}` : ""; };
  const aiAvatarHue = (name) => [...String(name)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 360, 7);
  const aiInitials = (name) => { const words = String(name).replace(/\(.*?\)/g, "").split(/[\s.-]+/).filter(Boolean); return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2)).replace(/^(.)(.)$/, (m, a, b) => a.toUpperCase() + b); };
  const AI_STATUS = { connected: "Connected", available: `On ${THIS_COMPUTER}, not connected`, unavailable: "Not available" };
  const aiItem = (id) => (state.aiCatalog || []).find((item) => item.id === id);
  const aiRunnable = (item) => Boolean(item && item.runner === true);
  function aiPriority() {
    const tools = state.settings?.tools || {};
    const saved = Array.isArray(tools.providerPriority) ? tools.providerPriority : [];
    const runnable = (state.aiCatalog || []).filter(aiRunnable).map((item) => item.id);
    const order = saved.filter((id) => runnable.includes(id));
    // Codex sits right after ChatGPT the first time it appears.
    if (!order.includes("codex-cli") && runnable.includes("codex-cli")) { const at = order.indexOf("codex"); order.splice(at >= 0 ? at + 1 : order.length, 0, "codex-cli"); }
    for (const id of runnable) if (!order.includes(id)) order.push(id);
    return order;
  }
  function syncAiSelects(order) {
    const tools = state.settings?.tools || {};
    const options = (current, autoLabel) => `<option value="auto">${autoLabel}</option>${order.map((id) => `<option value="${escapeHtml(id)}"${id === current ? " selected" : ""}>${escapeHtml(providerLabel(id))}${aiItem(id)?.status === "connected" ? "" : " — not connected"}</option>`).join("")}`;
    const def = $("#setDefaultProvider");
    if (def) { const current = tools.defaultProvider || "auto"; def.innerHTML = options(current, "Auto (first connected)"); def.value = order.includes(current) ? current : "auto"; }
  }
  // "auto" on an agent means: follow the system default (Settings → AI Servers). Say which one that is.
  // Command-line tools keep their plain name (ChatGPT); desktop apps say so (ChatGPT (Software)).
  function aiServerName(id) {
    const item = aiItem(id);
    const name = providerLabel(id) || id;
    return item?.group === "desktop" ? `${name} (Software)` : name;
  }
  // AI Servers an agent can be switched to: connected and turned on, in the priority order.
  function availableAiServers() {
    return aiPriority().filter((id) => { const item = aiItem(id); return item?.status === "connected" && item.enabled !== false; });
  }
  function systemDefaultLabel() {
    const id = state.settings?.tools?.defaultProvider;
    return id && id !== "auto" ? `System default · ${aiServerName(id)}` : "System default · first available";
  }
  // Models for an AI Server, read from the tool itself (GET /api/ai-models). "auto" = the system default.
  const aiModelsMemo = new Map();
  async function fetchAiModels(server) {
    const key = server || "auto";
    const hit = aiModelsMemo.get(key);
    if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.data;
    try {
      const response = await fetch(`/api/ai-models?server=${encodeURIComponent(key)}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Could not read models.");
      if ((data.models || []).length) aiModelsMemo.set(key, { at: Date.now(), data });
      return data;
    } catch (error) {
      return { server: key, name: providerLabel(key) || key, models: [], current: null, note: error.message || "Could not read models." };
    }
  }
  // Fills a model <select>. On the system default it shows what that server uses, read-only:
  // a model is chosen per agent only after the agent gets its own AI Server.
  async function fillModelSelect(select, server, selected) {
    if (!select) return null;
    const want = server || "auto";
    const systemDefault = want === "auto";
    select.dataset.forServer = want;
    select.disabled = true;
    select.innerHTML = `<option value="">Loading models…</option>`;
    const data = await fetchAiModels(want);
    if (select.dataset.forServer !== want) return data;
    const name = (data.server && aiItem(data.server) ? aiServerName(data.server) : data.name) || "This AI Server";
    const label = data.current ? `${name}'s default · ${data.current.name}` : `${name}'s default model`;
    const models = data.models || [];
    const keep = !systemDefault && selected && selected !== "auto" && !models.some((model) => model.id === selected)
      ? `<option value="${escapeHtml(selected)}">${escapeHtml(selected)} (saved)</option>` : "";
    select.innerHTML = `<option value="">${escapeHtml(label)}</option>${models.map((model) => `<option value="${escapeHtml(model.id)}">${escapeHtml(model.name)}${model.name !== model.id ? ` · ${escapeHtml(model.id)}` : ""}</option>`).join("")}${keep}`;
    select.value = !systemDefault && selected && selected !== "auto" ? selected : "";
    select.disabled = systemDefault;
    select.title = data.note || (systemDefault ? "Pick an AI Server for this agent to choose its model." : "");
    return data;
  }

  function fillAgentServerOptions(current) {
    const select = $("#agentSettingServer");
    if (!select || !(state.aiCatalog || []).length) return;
    const order = availableAiServers();
    const kind = (item) => item.group === "cli" || item.group === "desktop" ? "" : " · text answers";
    select.innerHTML = `<option value="auto">${escapeHtml(systemDefaultLabel())}</option>${order.map((id) => `<option value="${escapeHtml(id)}">${escapeHtml(aiServerName(id))}${kind(aiItem(id))}</option>`).join("")}`;
    if (current && current !== "auto" && !order.includes(current)) select.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(current)}">${escapeHtml(aiServerName(current))} — not available</option>`);
    select.value = current || "auto";
  }
  function aiRowActions(item, ctx) {
    const esc = escapeHtml(item.id);
    const get = item.group !== "api" && item.status !== "unavailable" ? `<a class="ai-get" href="https://docs.ruxt.org/ai-servers.html#${escapeHtml(item.group || "cli")}" target="_blank" rel="noopener">Guide ↗</a>` : item.site ? `<a class="ai-get" href="${escapeHtml(item.site)}" target="_blank" rel="noopener">${item.group === "api" ? "Get a key" : "Get"} ↗</a>` : "";
    const tools = state.settings?.tools || {};
    const moves = ctx.rank ? `<button class="outline ai-move" type="button" data-ai-move="up" data-ai-id="${esc}" aria-label="Move ${escapeHtml(item.name)} up"${ctx.first ? " disabled" : ""}>↑</button><button class="outline ai-move" type="button" data-ai-move="down" data-ai-id="${esc}" aria-label="Move ${escapeHtml(item.name)} down"${ctx.last ? " disabled" : ""}>↓</button>` : "";
    const toggle = `<button class="server-toggle ${item.enabled ? "is-on" : "is-off"}" type="button" role="switch" aria-checked="${item.enabled}" aria-label="${escapeHtml(item.name)} on or off" data-ai-toggle="${esc}"><span class="server-toggle-knob"></span><span class="server-toggle-label">${item.enabled ? "On" : "Off"}</span></button>`;
    const isDefault = tools.defaultProvider === item.id;
    const makeDefault = item.status === "connected" && !isDefault ? `<button class="link-button" type="button" data-ai-default="${esc}">Make default</button>` : "";
    const recheck = item.noCredit ? `<button class="outline" type="button" data-ai-recheck="${esc}" title="Press after adding credit. The next task shows whether it works.">I’ve added credit</button>` : "";
    if (item.group === "desktop") {
      if (!item.installed) return get;
      const open = `<button class="outline" type="button" data-ai-open="${esc}">${item.opensFolders ? "Open folder" : "Open app"}</button>`;
      if (item.runner && item.poweredBy) return `${makeDefault}${recheck}${open}${toggle}${moves}`;
      if (item.twin && item.twinStatus === "available") return `<button class="primary" type="button" data-ai-twin="${escapeHtml(item.twin)}" data-ai-from="${esc}">Finish setup</button>${open}`;
      if (item.twin && item.twinCanInstall) return `<button class="primary" type="button" data-ai-create="${escapeHtml(item.twin)}" data-ai-from="${esc}">Create AI server</button>${open}`;
      return open;
    }
    if (item.group === "cli") {
      if (item.listedOnly) return get;
      if (item.status === "unavailable") return item.canInstall && ctx.mode !== "noinstall" ? `<button class="outline" type="button" data-cli-open="${esc}">Install</button>${get}` : get;
      if (item.needsSignIn && item.canSignIn) return `<button class="primary" type="button" data-cli-signin="${esc}">Sign in</button>${toggle}${moves}`;
      return `${makeDefault}${recheck}${toggle}${moves}`;
    }
    if (item.group === "api" && !item.hasKey) return `<button class="outline" type="button" data-ai-key="${esc}">Add key</button>${get}`;
    if (item.group === "api") return `${makeDefault}${recheck}<button class="link-button" type="button" data-ai-key="${esc}">Key and model</button>${toggle}${moves}`;
    if (item.status === "unavailable") return `${get}${moves}`;
    return `${makeDefault}${toggle}${moves}`;
  }
  function aiRowExtra(item) {
    const esc = escapeHtml(item.id);
    let html = "";
    if (item.group === "cli" && item.setup) {
      const tool = state.toolsSnapshot.find((entry) => entry.id === item.id) || { setup: item.setup, needsSignIn: item.needsSignIn, taskCapable: item.status === "connected" };
      const job = state.cliSetup?.jobs?.[item.id];
      const fromDesktop = state.aiSetupFrom && state.aiSetupFrom !== item.id && aiItem(state.aiSetupFrom)?.twin === item.id;
      if (!fromDesktop && (job || state.cliSetup?.open === item.id || state.cliSetup?.signingIn?.[item.id] || item.needsSignIn)) html += cliSetupBlock(item.id, tool);
    }
    if (item.group === "desktop" && item.twin && state.aiSetupFrom === item.id) {
      const twinItem = aiItem(item.twin) || {};
      const twinTool = state.toolsSnapshot.find((entry) => entry.id === item.twin) || { setup: twinItem.setup, needsSignIn: twinItem.needsSignIn, taskCapable: twinItem.status === "connected" };
      const block = cliSetupBlock(item.twin, twinTool);
      if (block) html += `<p class="ai-twin-note">${escapeHtml(item.name)} becomes an AI server through ${escapeHtml(item.twinName)}, its command-line tool.</p>${block}`;
    }
    if (item.group === "api" && state.aiKeyOpen === item.id) {
      const models = item.models || [];
      html += `<div class="cli-setup ai-key-form"><p><b>${escapeHtml(item.name)}</b>${item.blurb ? ` · ${escapeHtml(item.blurb.replace(/\.$/, ""))}` : ""}. Your key is saved in the ${escapeHtml(state.aiKeyStore || "macOS Keychain")}, not in RuXt’s files, and is never shown again.</p>
        <div class="cli-setup-actions"><input type="password" autocomplete="off" spellcheck="false" placeholder="${item.hasKey ? "Paste a new key to replace it" : "Paste your API key"}" data-ai-key-input="${esc}" aria-label="${escapeHtml(item.name)} API key" /><button class="primary" type="button" data-ai-key-save="${esc}">Save key</button>${item.hasKey ? `<button class="outline" type="button" data-ai-key-remove="${esc}">Remove key</button>` : ""}<button class="link-button" type="button" data-ai-key-close="${esc}">Close</button></div>
        ${item.hasKey && models.length ? `<label class="ai-model-pick">Model RuXt uses<select data-ai-model="${esc}"><option value="">Pick a model</option>${models.map((model) => `<option value="${escapeHtml(model)}"${model === item.model ? " selected" : ""}>${escapeHtml(model)}</option>`).join("")}</select></label>` : ""}
        <span class="ai-key-note" data-ai-key-note="${esc}"></span></div>`;
    }
    return html;
  }
  function renderAiCatalog() {
    const box = $("#aiCatalog");
    const all = state.aiCatalog || [];
    if (!box) return;
    if (!all.length) { box.innerHTML = `<p class="settings-help">Checking AI tools…</p>`; return; }
    syncAiSelects(aiPriority());
    box.innerHTML = aiCatalogMarkup();
  }
  // The AI server list, shared by Settings → AI Servers and the setup card. Setup passes its own
  // row buttons (opts.actions) and the server it has chosen (opts.selected); everything else is the same.
  function aiCatalogMarkup(opts = {}) {
    const all = state.aiCatalog || [];
    const picker = typeof opts.actions === "function";
    const rowActions = opts.actions || aiRowActions;
    const tools = state.settings?.tools || {};
    const mode = "cli";
    const filter = opts.filter || (picker ? "all" : state.aiFilter) || "all";
    const order = aiPriority();
    // In "No installs", command-line tools other than ChatGPT are left out of the list (and of task routing).
    const visibleAll = all;
    const count = (status) => visibleAll.filter((item) => item.status === status).length;
    const isLive = (id) => aiItem(id)?.status === "connected";
    const chosenDefault = picker ? (opts.selected || "") : tools.defaultProvider && tools.defaultProvider !== "auto" ? tools.defaultProvider : "";
    const firstLive = order.find(isLive) || "";
    const defaultId = chosenDefault && isLive(chosenDefault) ? chosenDefault : firstLive;
    const defaultNote = chosenDefault && !isLive(chosenDefault) ? ` <span class="ai-warn">(${escapeHtml(providerLabel(chosenDefault))} ${aiItem(chosenDefault)?.noCredit ? "has no credit left" : "is not connected"})</span>` : "";
    let rankCounter = 0;
    const rankOf = new Map(order.map((id) => [id, ++rankCounter]));
    const groupsHtml = AI_GROUPS.map(([group, title, help]) => {
      let items = visibleAll.filter((item) => item.group === group);
      if (group === "desktop") items = items.sort((a, b) => Number(b.installed) - Number(a.installed));
      else items = items.sort((a, b) => (Number(Boolean(a.listedOnly)) - Number(Boolean(b.listedOnly))) || ((rankOf.get(a.id) || 999) - (rankOf.get(b.id) || 999)));
      const connected = items.filter((item) => item.status === "connected").length;
      const onMac = items.filter((item) => item.status !== "unavailable").length;
      const ranked = items.filter((item) => rankOf.has(item.id));
      const rows = items.filter((item) => filter === "all" || item.status === filter).map((item, index) => {
        const rank = rankOf.get(item.id);
        return `<div class="ai-row is-${item.status}${item.enabled === false ? " is-off" : ""}" data-ai-row="${escapeHtml(item.id)}">
          <span class="ai-avatar${AI_LOGO_FOR[item.id] ? ` has-logo is-${AI_LOGO_FOR[item.id]}` : ""}" style="--hue:${aiAvatarHue(item.name)}${aiLogoStyle(item.id)}" aria-hidden="true">${aiLogo(item.id) || escapeHtml(aiInitials(item.name))}<i class="ai-dot" title="${AI_STATUS[item.status]}"></i></span>
          <div class="ai-main"><div class="ai-name"><strong>${escapeHtml(item.name)}</strong>${item.id === defaultId ? `<span class="ai-badge">Default</span>` : ""}${item.vendor && !item.name.toLowerCase().startsWith(item.vendor.toLowerCase()) ? `<small>${escapeHtml(item.vendor)}</small>` : ""}</div>
          <div class="ai-status">${group === "desktop" || item.status === "unavailable" || item.noCredit ? escapeHtml(item.statusText || AI_STATUS[item.status]) : `${escapeHtml(AI_STATUS[item.status])} · ${escapeHtml(item.statusText || "")}`}</div>
          ${picker ? "" : aiRowExtra(item)}</div>
          <div class="ai-actions">${rowActions(item, { rank, first: ranked[0]?.id === item.id, last: ranked[ranked.length - 1]?.id === item.id, mode })}</div></div>`;
      }).join("");
      const custom = group === "local" && !picker ? `<div class="ai-row ai-row-add"><span class="ai-avatar ai-avatar-add" aria-hidden="true">+</span><div class="ai-main"><strong>Add a custom server</strong><div class="ai-status">OpenAI-compatible or Ollama endpoint on any machine</div></div><div class="ai-actions"><button class="outline" type="button" data-ai-custom>Add</button></div></div>` : "";
      const hiddenNote = group === "cli" && mode === "noinstall" ? `<p class="ai-group-note">Command-line tools are hidden in “No installs”. ${all.filter((item) => item.group === "cli" && item.id !== "codex" && item.status !== "unavailable").length} are on ${THIS_COMPUTER}.</p>` : "";
      if (!rows && !custom && !hiddenNote) return "";
      const tally = "";
      return `<section class="ai-group ai-group-${group}"><div class="ai-group-head"><span class="ai-group-icon" style="background:${AI_GROUP_ICONS[group].bg}" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${AI_GROUP_ICONS[group].svg}</svg></span><div><strong>${title}</strong><small>${help}</small></div><span class="ai-group-end">${items.filter((x) => x.status === "connected").slice(0, 5).map((x) => `<span class="ai-avatar ai-mini" style="--hue:0${aiLogoStyle(x.id)}" title="${escapeHtml(x.name)}">${aiLogo(x.id) || escapeHtml(aiInitials(x.name))}</span>`).join("")}<span class="ai-tally"><b>${group === "desktop" ? onMac : connected}</b>/${items.length}</span></span></div>${hiddenNote}${rows || (filter !== "all" ? `<p class="ai-group-note">None in this group.</p>` : "")}${filter === "all" ? custom : ""}</section>`;
    }).join("");
    const total = visibleAll.length || 1;
    const summary = picker
      ? `<div class="ai-summary"><div><span class="ai-summary-label">Your choice</span><strong>${escapeHtml(opts.selected ? aiServerName(opts.selected) : "Not chosen yet")}</strong></div><small>Your agents use this AI. You can add more and change the order later in Settings → AI Servers.</small></div>`
      : `<div class="ai-summary"><div><span class="ai-summary-label">Default</span><strong>${escapeHtml(defaultId ? providerLabel(defaultId) : "Nothing connected")}</strong>${defaultNote}</div><small>Agents use the default unless one has its own AI Server. If that server isn't ready, the next connected one in this order is used.</small></div>`;
    return `
      <div class="ai-counts">${[["all", "AI Servers", visibleAll.length], ["connected", "Connected", count("connected")], ["available", `On ${THIS_COMPUTER}, not connected`, count("available")], ["unavailable", "Not available", count("unavailable")]].map(([key, label, n]) => `<button type="button" class="is-${key}${filter === key ? " on" : ""}" data-ai-filter="${key}" aria-pressed="${filter === key}"><b>${n}</b><small>${label}</small></button>`).join("")}</div>
      <div class="ai-meter" aria-hidden="true">${["connected", "available", "unavailable"].map((key) => `<span class="is-${key}" style="flex:${count(key)}"></span>`).join("")}</div>
      ${summary}
      ${groupsHtml}`;
  }
  // Setup can choose any server RuXt can run tasks on: command-line tools (installed or installable),
  // API services (a key is added next), running local servers and desktop apps with an engine.
  function aiPickable(item) {
    if (!item || item.listedOnly || item.runner !== true) return false;
    if (item.group === "cli") return item.status !== "unavailable" || Boolean(item.canInstall);
    if (item.group === "api") return true;
    // A desktop app with an engine is ready as is. One with a matching command-line tool (ChatGPT → Codex)
    // can be chosen before it's ready: setup gets that tool installed and signed in.
    if (item.group === "desktop") return Boolean(item.installed && item.poweredBy) || Boolean(item.twin && aiItem(item.twin)?.runner);
    return item.status === "connected";
  }
  function aiPickActions(item, selected) {
    const get = item.group !== "api" && item.status !== "unavailable" ? `<a class="ai-get" href="https://docs.ruxt.org/ai-servers.html#${escapeHtml(item.group || "cli")}" target="_blank" rel="noopener">Guide ↗</a>` : item.site ? `<a class="ai-get" href="${escapeHtml(item.site)}" target="_blank" rel="noopener">${item.group === "api" ? "Get a key" : "Get"} ↗</a>` : "";
    if (!aiPickable(item)) return get;
    const on = selected === item.id;
    // Links open in a separate tab (or the browser, from the installed app); this list refreshes itself.
    return `<button class="${on ? "primary" : "outline"}" type="button" data-ai-pick="${escapeHtml(item.id)}" aria-pressed="${on}">${on ? "✓ Chosen" : "Choose"}</button>${item.status !== "connected" || (item.group === "api" && !item.hasKey) ? get : ""}`;
  }
  async function saveAiTools(message) { await saveSettingsSection("tools", "#toolsSavedNote", message); renderAiCatalog(); }
  async function onAiCatalogClick(event) {
    const el = event.target.closest("[data-ai-recheck],[data-ai-create],[data-ai-twin],[data-ai-filter],[data-ai-mode],[data-ai-toggle],[data-ai-default],[data-ai-move],[data-ai-open],[data-ai-key],[data-ai-key-save],[data-ai-key-remove],[data-ai-key-close],[data-ai-custom]");
    if (!el) return;
    event.preventDefault();
    const d = el.dataset;
    state.settings.tools = { ...(state.settings.tools || {}) };
    const tools = state.settings.tools;
    try {
      if (d.aiFilter) { state.aiFilter = d.aiFilter; renderAiCatalog(); return; }
      if (d.aiMode) { if (tools.setupMode === d.aiMode || (!tools.setupMode && d.aiMode === "cli")) return; tools.setupMode = d.aiMode; await saveAiTools(d.aiMode === "noinstall" ? "No installs: RuXt uses only the ChatGPT app, local servers, API keys and desktop apps." : "Command-line tools are back on."); return; }
      if (d.aiRecheck) { await fetch("/api/tools/credit-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: d.aiRecheck }) }); await refreshToolsStatus({ fresh: true }); toast(`${providerLabel(d.aiRecheck)} will be used for the next task.`); renderAiCatalog(); return; }
      if (d.aiToggle) { const on = tools.providerEnabled?.[d.aiToggle] !== false; tools.providerEnabled = { ...(tools.providerEnabled || {}), [d.aiToggle]: !on }; await saveAiTools(`${providerLabel(d.aiToggle)} switched ${on ? "off" : "on"}.`); await refreshToolsStatus({}); return; }
      if (d.aiDefault) { tools.priorityInitialized = true; tools.providerPriority = aiPriority(); await chooseDefaultAiServer(d.aiDefault); renderAiCatalog(); return; }
      if (d.aiMove) {
        const order = aiPriority(); const group = aiItem(d.aiId)?.group;
        const same = order.filter((id) => aiItem(id)?.group === group && !aiItem(id)?.listedOnly);
        const at = same.indexOf(d.aiId); const other = same[d.aiMove === "up" ? at - 1 : at + 1];
        if (!other) return;
        const a = order.indexOf(d.aiId); const b = order.indexOf(other); [order[a], order[b]] = [order[b], order[a]];
        tools.providerPriority = order; await saveAiTools(`${providerLabel(d.aiId)} moved ${d.aiMove}.`); return;
      }
      if (d.aiCreate) { state.aiSetupFrom = d.aiFrom; state.cliSetup.open = d.aiCreate; renderAiCatalog(); return; }
      if (d.aiTwin) { state.aiSetupFrom = d.aiFrom; state.cliSetup.signingIn = { ...(state.cliSetup.signingIn || {}) }; renderAiCatalog(); const twin = aiItem(d.aiTwin); if (twin?.needsSignIn && twin.canSignIn) { await cliSetupAction("sign-in", d.aiTwin); followCliSignIn(d.aiTwin); toast(`${TERMINAL_NAME} opened. Sign in there, then come back.`); renderAiCatalog(); } else { toast(`${twin?.name || "The CLI"}: ${twin?.statusText || "not ready"}`); } return; }
      if (d.aiOpen) {
        const response = await fetch("/api/tools/open-workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: d.aiOpen, agent: state.selected?.id || "" }) });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw Error(payload.error || "Could not open the app.");
        toast(payload.folder ? `Opened ${payload.folder} in ${payload.app}.` : `Opened ${payload.app}.`); return;
      }
      if (d.aiKey) { state.aiKeyOpen = state.aiKeyOpen === d.aiKey ? null : d.aiKey; renderAiCatalog(); setTimeout(() => document.querySelector(`[data-ai-key-input="${CSS.escape(d.aiKey)}"]`)?.focus(), 0); return; }
      if (d.aiKeyClose) { state.aiKeyOpen = null; renderAiCatalog(); return; }
      if (d.aiKeySave || d.aiKeyRemove) {
        const id = d.aiKeySave || d.aiKeyRemove;
        const input = document.querySelector(`[data-ai-key-input="${CSS.escape(id)}"]`);
        const note = document.querySelector(`[data-ai-key-note="${CSS.escape(id)}"]`);
        if (d.aiKeySave && !input?.value.trim()) { if (note) note.textContent = "Paste a key first."; return; }
        el.disabled = true; if (note) note.textContent = d.aiKeySave ? "Checking the key…" : "Removing…";
        const response = await fetch(d.aiKeySave ? "/api/ai/keys" : "/api/ai/keys/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d.aiKeySave ? { id, key: input.value.trim() } : { id }) });
        if (input) input.value = "";
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw Error(payload.error || "Could not save the key.");
        toast(d.aiKeyRemove ? `${providerLabel(id)} key removed.` : payload.connected ? `${providerLabel(id)} is connected. Pick the model RuXt should use.` : `Key saved, but ${providerLabel(id)} didn’t answer: ${payload.error || "try again later"}.`);
        await refreshToolsStatus({ fresh: true }); return;
      }
      if (d.aiCustom !== undefined) { const details = $("#customServerDetails"); if (details) { details.open = true; details.scrollIntoView({ behavior: "smooth", block: "center" }); $("#customServerName")?.focus(); } return; }
    } catch (error) { toast(error.message); renderAiCatalog(); }
  }
  async function onAiCatalogChange(event) {
    const el = event.target;
    state.settings.tools = { ...(state.settings.tools || {}) };
    const tools = state.settings.tools;
    if (el.dataset.aiModel) {
      tools.apiServices = { ...(tools.apiServices || {}), [el.dataset.aiModel]: { ...(tools.apiServices?.[el.dataset.aiModel] || {}), model: el.value } };
      await saveSettingsSection("tools", "#toolsSavedNote", `${providerLabel(el.dataset.aiModel)} will use ${el.value || "its first model"}.`);
      return;
    }
  }

  function renderToolsPriority() {
    const list = $("#toolsPriorityList");
    if (!list) return;
    queueMicrotask(renderAiCatalog);
    const configured = state.settings?.tools || {};
    const priority = Array.isArray(configured.providerPriority) && configured.providerPriority.length ? configured.providerPriority : ["ollama", "lmstudio", "codex", "claude", "cursor", "antigravity", "gemini", "windsurf", "aider"];
    const customServers = Array.isArray(configured.customServers) ? configured.customServers : [];
    const ids = [...new Set([...priority, "ollama", "lmstudio", "codex", "claude", "cursor", "antigravity", "gemini", "windsurf", "aider", ...state.localProviders.map((provider) => provider.id), ...customServers.map((server) => server.id)])];
    list.innerHTML = ids.map((id, index) => {
      const local = chatServer(id) || state.localProviders.find((provider) => provider.id === id);
      const tool = state.toolsSnapshot.find((item) => item.id === id) || customServers.find((item) => item.id === id);
      const available = local ? local.connected : Boolean(tool?.connected);
      const chat = isChatServerId(id);
      const enabled = configured.providerEnabled?.[id] !== false;
      const isDefault = configured.defaultProvider === id;
      // Only these have a task runner in RuXt today; the rest can be listed but cannot run agent tasks yet.
      const runner = AI_TASK_RUNNERS.includes(id) || chat;
      const availability = chat
        ? (!available ? `Not running${local?.endpoint ? ` at ${local.endpoint}` : ""}` : chatServerHasModel(id) ? "Available · answers in text only (no commands or files)" : "Running, but no model is loaded")
        : tool?.editorOnly ? "Editor only"
        : !runner ? (available ? "Detected · RuXt can't run agent tasks here yet" : "RuXt can't run agent tasks here yet")
        : tool?.needsSignIn ? "Needs sign-in"
        : tool?.setup && !tool.setup.cliInstalled ? "Not installed"
        : tool?.taskCapable === false ? "Unavailable for tasks" : (tool?.taskCapable || available ? "Available" : "Not detected yet");
      const availabilityText = id === "codex" && !enabled && tool?.taskCapable
        ? "AI Server Off · CLI connected; explicit computer-use handoffs remain available"
               : `${escapeHtml(availability)}${(runner || tool?.editorOnly) && !chat && tool?.detail ? ` · ${escapeHtml(tool.detail)}` : ""}`;
      const openWorkspace = id === "cursor" && available ? `<button class="outline tools-priority-open" type="button" data-open-provider-workspace="cursor">Open agent workspace</button>`
        : id === "windsurf" && tool?.installed ? `<button class="outline tools-priority-open" type="button" data-open-provider-workspace="windsurf">Open in Windsurf</button>` : "";
      const canDefault = runner || isDefault;
      const setupBlock = cliSetupBlock(id, tool);
      return `<div class="tools-priority-row ${enabled ? "" : "disabled"}${runner ? "" : " is-no-runner"}"><span class="tools-priority-number">${index + 1}</span><div class="tools-priority-main"><strong>${escapeHtml(providerLabel(id))}${isDefault ? " · Default" : ""}</strong><small>${availabilityText}${local?.models?.length ? ` · ${local.models.length} model${local.models.length === 1 ? "" : "s"}` : ""}</small>${openWorkspace}${setupBlock}</div><button class="server-toggle ${enabled ? "is-on" : "is-off"}" type="button" role="switch" aria-checked="${enabled ? "true" : "false"}" aria-label="${escapeHtml(providerLabel(id))} AI Server" data-provider-toggle="${escapeHtml(id)}"><span class="server-toggle-knob"></span><span class="server-toggle-label">${enabled ? "On" : "Off"}</span></button><button class="server-default-toggle ${isDefault ? "is-on" : "is-off"}" type="button" role="switch" aria-checked="${isDefault ? "true" : "false"}" aria-label="Make ${escapeHtml(providerLabel(id))} the default AI Server" data-provider-default="${escapeHtml(id)}"${canDefault ? "" : ` disabled title="RuXt can't run agent tasks on ${escapeHtml(providerLabel(id))} yet"`}><span class="server-toggle-knob"></span><span class="server-toggle-label">${isDefault ? "Default" : "Set default"}</span></button><button class="outline tools-priority-move" type="button" data-provider-move="up" data-provider-id="${escapeHtml(id)}" ${index === 0 ? "disabled" : ""}>↑</button><button class="outline tools-priority-move" type="button" data-provider-move="down" data-provider-id="${escapeHtml(id)}" ${index === ids.length - 1 ? "disabled" : ""}>↓</button></div>`;
    }).join("");
    const modelOptions = (state.httpServers || []).length
      ? state.httpServers.flatMap((server) => (server.models || []).map((name) => ({ id: name, name, provider: server.id })))
      : state.localProviders.flatMap((provider) => (provider.models || []).map((model) => ({ ...model, provider: provider.id })));
    const defaultSelect = $("#setDefaultProvider");
    if (defaultSelect) {
      const current = configured.defaultProvider || defaultSelect.value || "auto";
      const choices = ["codex", "cursor", "claude", "antigravity", "gemini", "aider", "ollama", "lmstudio", ...customServers.map((server) => server.id)];
      defaultSelect.innerHTML = `<option value="auto">Auto (first available)</option>${choices.map((id) => `<option value="${escapeHtml(id)}">${escapeHtml(providerLabel(id))}${aiServerReady(id) ? "" : " — not ready"}</option>`).join("")}`;
      defaultSelect.value = choices.includes(current) ? current : "auto";
    }
    ["#setChatModel", "#setCodingModel"].forEach((selector) => {
      const select = $(selector); if (!select) return;
      const selected = selector === "#setChatModel" ? configured.chatModel : configured.codingModel;
      select.innerHTML = `<option value="">Use provider default</option>${modelOptions.map((model) => `<option value="${escapeHtml(model.provider + ":" + model.id)}">${escapeHtml(providerLabel(model.provider) + " · " + model.name)}</option>`).join("")}`;
      select.value = selected || "";
    });
  }

  async function refreshLocalModels() {
    try {
      const ollama = encodeURIComponent($("#setOllamaEndpoint")?.value.trim() || "http://127.0.0.1:11434");
      const lmstudio = encodeURIComponent($("#setLmStudioEndpoint")?.value.trim() || "http://127.0.0.1:1235/v1");
      const response = await fetch(`/api/local-models?ollama=${ollama}&lmstudio=${lmstudio}`);
      state.localProviders = (await response.json()).providers || [];
      renderToolsPriority();
      toast("Local model status refreshed.");
    } catch (_) { toast("Could not check local model providers."); }
  }

  function renderSettingsToolsStatus() {
    const box = $("#settingsToolsStatus");
    if (!box) return;
    const tools = state.toolsSnapshot.length ? state.toolsSnapshot : [
      { name: "Codex", state: "missing", label: "Not checked yet", connected: false, detail: "" },
      { name: "Cursor", state: "missing", label: "Not checked yet", connected: false, detail: "" },
      { name: "Antigravity", state: "missing", label: "Not checked yet", connected: false, detail: "" },
      { name: "Claude Code", state: "missing", label: "Not checked yet", connected: false, detail: "" },
      { name: "Gemini CLI", state: "missing", label: "Not checked yet", connected: false, detail: "" },
      { name: "Windsurf", state: "missing", label: "Not checked yet", connected: false, detail: "" },
      { name: "Aider", state: "missing", label: "Not checked yet", connected: false, detail: "" }
    ];
    box.innerHTML = tools.map((tool) => `
      <div class="settings-tool-row ${escapeHtml(tool.state || "missing")}">
        <span class="tool-dot" aria-hidden="true"></span>
        <div><strong>${escapeHtml(tool.name)}</strong><small>${escapeHtml(tool.label || "Not connected")}${tool.detail ? ` · ${escapeHtml(tool.detail)}` : ""}</small></div>
      </div>`).join("");
  }

  function renderCustomServers() {
    const list = $("#customServerList"); if (!list) return;
    const servers = Array.isArray(state.settings?.tools?.customServers) ? state.settings.tools.customServers : [];
    list.innerHTML = servers.length ? servers.map((server) => `<div class="custom-server-row"><div><strong>${escapeHtml(server.name)}</strong><small>${escapeHtml(server.endpoint)} · ${server.connected ? "Connected" : "Not tested"}${server.local ? " · Private" : ""}</small></div><div><button class="outline" type="button" data-test-custom-server="${escapeHtml(server.id)}">Test</button><button class="outline danger-action" type="button" data-remove-custom-server="${escapeHtml(server.id)}">Remove</button></div></div>`).join("") : `<div class="settings-help">No custom servers added yet.</div>`;
    $$('[data-test-custom-server]', list).forEach((button) => button.addEventListener("click", async () => { const server = servers.find((item) => item.id === button.dataset.testCustomServer); if (!server) return; button.disabled = true; button.textContent = "Testing…"; try { const response = await fetch("/api/tools/custom-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: server.endpoint, type: server.type }) }); const result = await response.json(); server.connected = Boolean(result.connected); server.latencyMs = Number(result.latencyMs || 0); server.lastChecked = Date.now(); await saveSettingsSection("tools", "#toolsSavedNote", server.connected ? `${server.name} connected (${server.latencyMs || "—"} ms).` : `${server.name} is unavailable.`); renderCustomServers(); refreshToolsStatus(); } catch (_) { toast("Could not test this server."); } finally { button.disabled = false; } }));
    $$('[data-remove-custom-server]', list).forEach((button) => button.addEventListener("click", async () => { state.settings.tools.customServers = servers.filter((item) => item.id !== button.dataset.removeCustomServer); renderCustomServers(); renderToolsPriority(); await saveSettingsSection("tools", "#toolsSavedNote", "Custom server removed."); }));
  }

  async function addCustomServer() {
    const name = $("#customServerName")?.value.trim(); const endpoint = $("#customServerEndpoint")?.value.trim();
    if (!name || !endpoint) return toast("Add a server name and endpoint first.");
    state.settings.tools.customServers = Array.isArray(state.settings.tools.customServers) ? state.settings.tools.customServers : [];
    state.settings.tools.customServers.push({ id: `custom_${Date.now()}`, name, endpoint, type: $("#customServerType")?.value || "openai", model: $("#customServerModel")?.value.trim() || "", local: Boolean($("#customServerLocal")?.checked), connected: false });
    ["#customServerName", "#customServerEndpoint", "#customServerModel"].forEach((id) => { if ($(id)) $(id).value = ""; });
    if ($("#customServerLocal")) $("#customServerLocal").checked = false;
    renderCustomServers(); renderToolsPriority(); await saveSettingsSection("tools", "#toolsSavedNote", "Custom server added. Test it to connect.");
  }

  const localServerGuides = {
    ollama: { title: "Ollama · simplest local setup", steps: ["Install Ollama from ollama.com/download.", `Open ${TERMINAL_NAME} and run: ollama serve`, "Download a small model: ollama run qwen3:1.7b", "Keep the default endpoint: http://127.0.0.1:11434"], command: "ollama run qwen3:1.7b", endpoint: "http://127.0.0.1:11434" },
    lmstudio: { title: "LM Studio · visual local setup", steps: ["Install LM Studio from lmstudio.ai.", "Download a model in the Discover tab.", "Open Developer → Local Server and press Start Server.", "Use the OpenAI-compatible endpoint: http://127.0.0.1:1235/v1"], command: "# Start the server from LM Studio → Developer", endpoint: "http://127.0.0.1:1235/v1" },
    llamacpp: { title: "llama.cpp · advanced local setup", steps: ["Install llama.cpp with your package manager or build it from GitHub.", "Download a compatible GGUF model.", "Start the OpenAI-compatible server with llama-server.", "Set the endpoint to the URL printed by llama-server."], command: "llama-server -m ./model.gguf --port 8080", endpoint: "http://127.0.0.1:8080/v1" }
  };

  function renderLocalServerGuide(kind = "ollama") {
    const guide = localServerGuides[kind] || localServerGuides.ollama;
    $$("[data-local-guide]").forEach((button) => button.classList.toggle("active", button.dataset.localGuide === kind));
    const content = $("#localGuideContent"); if (!content) return;
    content.innerHTML = `<h3>${escapeHtml(guide.title)}</h3><ol>${guide.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol><div class="local-guide-command"><code>${escapeHtml(guide.command)}</code><button class="outline" type="button" id="copyLocalGuideCommand">Copy command</button><button class="outline" type="button" id="useLocalGuideEndpoint">Use endpoint</button></div>`;
    $("#copyLocalGuideCommand")?.addEventListener("click", async () => { try { await navigator.clipboard.writeText(guide.command); toast("Setup command copied."); } catch (_) { toast(guide.command); } });
    $("#useLocalGuideEndpoint")?.addEventListener("click", () => { if ($("#customServerName")) $("#customServerName").value = kind === "ollama" ? "Ollama" : kind === "lmstudio" ? "LM Studio" : "llama.cpp"; if ($("#customServerType")) $("#customServerType").value = kind === "ollama" ? "ollama" : "openai"; if ($("#customServerEndpoint")) $("#customServerEndpoint").value = guide.endpoint; if ($("#customServerLocal")) $("#customServerLocal").checked = true; toast("Endpoint added to the custom server form."); });
  }

  async function refreshLocalSetup() {
    const status = $("#localSetupStatus"); if (status) status.textContent = "Checking Ollama and LM Studio…";
    try { const ollama = encodeURIComponent($("#setOllamaEndpoint")?.value.trim() || "http://127.0.0.1:11434"); const lmstudio = encodeURIComponent($("#setLmStudioEndpoint")?.value.trim() || "http://127.0.0.1:1235/v1"); const payload = await (await fetch(`/api/local-models?ollama=${ollama}&lmstudio=${lmstudio}`)).json(); const summary = (payload.providers || []).map((provider) => `${provider.name}: ${provider.connected ? `${provider.models.length} model(s) ready` : "not running"}`).join(" · "); if (status) status.textContent = summary || "No local runtimes detected yet."; } catch (_) { if (status) status.textContent = "Could not check local runtimes."; }
  }

  function renderSettings() {
    showSettingsTab(state.settingsTab || "workspace");
    showCustomizeTab(state.customizeTab || "themes");
    fillSettingsForms();
    renderSettingsToolsStatus();
    renderToolsPriority();
    renderCustomServers();
    renderLocalServerGuide("ollama");
    renderSettingsAgents();
    renderSettingsActivity();
    applyThemeFromSettings();
    renderThemeLibrary();
    filterSettingsTabs($("#settingsTabSearch")?.value || "");
  }

  function filterSettingsTabs(query = "") {
    const needle = String(query || "").trim().toLowerCase();
    const keywords = { workspace: "name language time zone date currency default page density autonomy", tools: "models ollama lm studio routing provider supervisor endpoint local cloud", agents: "suspend remove clone permissions roster", security: "permissions safety emergency stop allowlist websites commands", privacy: "backup retention redact keys export uam storage", automation: "schedule retries parallel dry run", integrations: "browser files office calendar email folder", profile: "autofill passport address identity contact", themes: "theme colors appearance customize", activity: "history log", diagnostics: "logs repair bridge", updates: "version upgrade", about: "license copyright version" };
    $$('#settingsPage [data-settings-tab]').forEach((button) => { const hay = `${button.textContent} ${keywords[button.dataset.settingsTab] || ""}`.toLowerCase(); button.hidden = Boolean(needle && !hay.includes(needle)); });
    $$('#settingsPage [data-settings-group]').forEach((group) => { group.hidden = !$$('[data-settings-tab]', group).some((button) => !button.hidden); });
  }


  function renderSettingsAgents() {
    const box = $("#settingsAgentsList");
    if (!box) return;
    const servers = (state.aiCatalog || []).length ? ["auto", ...availableAiServers()] : ["auto", "codex", "claude", "cursor", "gemini", "aider", "ollama", "lmstudio", ...(state.settings.tools?.customServers || []).map((server) => server.id)];
    const agents = state.agents || [];
    const info = agents.map((agent) => {
      const status = colleagueStatus(agent);
      const suspended = status === "suspended";
      const health = suspended ? "suspended" : (agent.error ? "attention" : "active");
      return { agent, suspended, health, last: agentLastUserAt(agent) };
    });
    if (!agents.length) { box.innerHTML = `<div class="roster-empty"><span>✦</span><strong>No agents yet</strong><p class="settings-help">Add an agent and it will appear here.</p></div>`; return; }
    const filter = state.settingsAgentFilter || "all";
    if (!agents.some((agent) => agent.id === state.settingsAgentSelected)) state.settingsAgentSelected = agents[0].id;
    const counts = { all: info.length, active: info.filter((i) => i.health === "active").length, attention: info.filter((i) => i.health === "attention").length, suspended: info.filter((i) => i.suspended).length };
    const chip = (key, label) => `<button type="button" class="roster-chip ${filter === key ? "active" : ""}" data-roster-filter="${key}"><b>${counts[key]}</b> ${label}</button>`;
    const avatar = (agent, cls) => `<span class="${cls}">${agent.image ? `<img src="${escapeHtml(agent.image)}" alt="" />` : escapeHtml(agent.avatar || agent.name?.[0] || "✦")}</span>`;
    const cards = info.map(({ agent, health }) => `<button type="button" class="roster-card is-${health} ${agent.id === state.settingsAgentSelected ? "selected" : ""}" data-roster-select="${escapeHtml(agent.id)}" data-roster-health="${health}" data-roster-name="${escapeHtml(`${agent.name || ""} ${agentTitle(agent, "")} ${agent.role || ""}`.toLowerCase())}" ${filter !== "all" && filter !== health ? "hidden" : ""}>${avatar(agent, "roster-avatar")}<span class="roster-card-text"><strong>${escapeHtml(agent.name || "Agent")}</strong><small>${escapeHtml(agentTitle(agent))}</small></span><i class="roster-dot" title="${health}"></i></button>`).join("");
    const pick = info.find((i) => i.agent.id === state.settingsAgentSelected) || info[0];
    const agent = pick.agent; const id = escapeHtml(agent.id);
    if (agent.aiServer && !servers.includes(agent.aiServer)) servers.push(agent.aiServer);
    const protectedAgent = Boolean(agent.protected);
    const permissions = { ...DEFAULT_AGENT_PERMISSIONS, ...(agent.permissions || {}) };
    const powers = [["useProfile", "☺", "Profile", "Read your saved profile"], ["autofill", "✎", "Autofill", "Fill forms for you"], ["submit", "➚", "Submit", "Send forms externally"], ["runCommands", "⌘", "Commands", "Run local commands"]];
    const healthLabel = { active: "Healthy", attention: "Needs attention", suspended: "Suspended" }[pick.health];
    box.innerHTML = `<div class="roster">
      <div class="roster-toolbar"><div class="roster-chips">${chip("all", "All")}${chip("active", "Healthy")}${chip("attention", "Attention")}${chip("suspended", "Suspended")}</div><input type="search" class="roster-search" id="rosterSearch" placeholder="Find an agent…" value="${escapeHtml(state.settingsAgentQuery || "")}" autocomplete="off" /></div>
      <div class="roster-body">
        <div class="roster-grid" role="list">${cards}<p class="roster-none settings-help" hidden>No agents match.</p></div>
        <article class="roster-detail is-${pick.health}">
          <div class="roster-detail-head">${avatar(agent, "roster-detail-avatar")}<div><h3>${escapeHtml(agent.name || "Agent")}${protectedAgent ? ` <span class="roster-badge">Protected</span>` : ""}</h3><p>${escapeHtml(agentTitle(agent))}</p><span class="roster-status"><i class="roster-dot"></i>${healthLabel} · Last active ${pick.last ? escapeHtml(formatWorkspaceDateTime(pick.last)) : "never"}</span></div><button class="outline" type="button" data-agent-action="open" data-agent-id="${id}">Open</button></div>
          <div class="roster-insights" data-agent-insights="${id}">Loading usage… · Version ${escapeHtml(agent.version || "1.0.0")}</div>
          <section class="roster-block"><h4>Brain</h4><label class="roster-brain">AI Server<select data-agent-field="server" data-agent-id="${id}">${servers.map((server) => `<option value="${server}" ${(agent.aiServer || "auto") === server ? "selected" : ""}>${escapeHtml(server === "auto" ? systemDefaultLabel() : aiServerName(server))}${server !== "auto" && (state.aiCatalog || []).length && !availableAiServers().includes(server) ? " — not available" : ""}</option>`).join("")}</select></label><label class="roster-brain">Model<select data-agent-field="model" data-agent-id="${id}"><option value="">Loading models…</option></select></label></section>
          <section class="roster-block"><h4>Powers</h4><div class="roster-powers">${powers.map(([key, icon, label, hint]) => `<label class="roster-power"><input type="checkbox" data-agent-permission="${key}" data-agent-id="${id}" ${permissions[key] ? "checked" : ""} /><span class="roster-power-icon" aria-hidden="true">${icon}</span><span><strong>${label}</strong><small>${hint}</small></span></label>`).join("")}</div></section>
          <section class="roster-block"><h4>Actions</h4><div class="roster-actions"><button class="outline" type="button" data-agent-action="clone" data-agent-id="${id}">⧉ Clone</button><button class="outline" type="button" data-agent-action="messages" data-agent-id="${id}">✉ Clear messages</button>${pick.suspended ? `<button class="outline" type="button" data-agent-action="restore" data-agent-id="${id}">▶ Restore</button>` : `<button class="outline" type="button" data-agent-action="suspend" data-agent-id="${id}">❚❚ Suspend</button>`}</div></section>
          <section class="roster-block roster-danger"><div><h4>Danger zone</h4><small>Deletes this agent’s memory, messages, threads, and activity.</small></div><button class="outline danger-action" type="button" data-agent-action="remove" data-agent-id="${id}" ${protectedAgent ? "disabled title=\"Protected agent\"" : ""}>Remove permanently</button></section>
        </article>
      </div>
    </div>`;
    applyRosterSearch();
    $$('[data-agent-insights]', box).forEach((node) => loadAgentInsights(node));
    fillModelSelect($('[data-agent-field="model"]', box), agent.aiServer || "auto", agent.model);
  }

  function applyRosterSearch() {
    const box = $("#settingsAgentsList"); if (!box) return;
    const needle = String(state.settingsAgentQuery || "").trim().toLowerCase();
    const filter = state.settingsAgentFilter || "all";
    let shown = 0;
    $$('[data-roster-select]', box).forEach((card) => { const visible = (filter === "all" || card.dataset.rosterHealth === filter) && (!needle || card.dataset.rosterName.includes(needle)); card.hidden = !visible; if (visible) shown += 1; });
    const none = $(".roster-none", box); if (none) none.hidden = shown > 0;
  }

  async function loadAgentInsights(node) {
    const agentId = node?.dataset.agentInsights; if (!agentId) return;
    try {
      const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/insights`);
      const stats = await response.json();
      const agent = agentById(agentId);
      const versions = Array.isArray(agent?.versionHistory) ? agent.versionHistory.length : 1;
      node.innerHTML = `${stats.tasks || 0} tasks · ${stats.completed || 0} completed · ${versions} version${versions === 1 ? "" : "s"}${stats.lastError ? ` · Last error: ${escapeHtml(String(stats.lastError.message).slice(0, 100))}` : ""}`;
    } catch (_) { node.textContent = "Usage stats unavailable"; }
  }

  async function suspendAgent(agentId, suspended = true) {
    const agent = agentById(agentId); if (!agent) return;
    agent.colleagueStatus = suspended ? "suspended" : "active";
    addActivity(`${agent.name} ${suspended ? "suspended" : "restored"}`, suspended ? "Agent hidden from the dashboard; memory preserved." : "Agent returned to the dashboard.", { type: "agent", agentId });
    if (suspended) await announceColleagueStatusChange(agent, "suspended", { quiet: true }).catch(() => {});
    await saveState(true); render(); renderSettingsAgents();
    toast(`${agent.name} ${suspended ? "suspended" : "restored"}.`);
  }

  async function cloneAgent(agentId, options = {}) {
    const source = agentById(agentId); if (!source) return null;
    const aiNameWords = ["Northstar", "Vector", "Prism", "Beacon", "Atlas", "Vertex", "Orbit"];
    const aiName = `${source.name} ${aiNameWords[Math.floor(Math.random() * aiNameWords.length)]} Challenger`;
    const name = options.auto ? aiName : window.prompt(options.comparison ? "Name your Agent vs Agent challenger" : "Name for the cloned agent", options.comparison ? `${source.name} Challenger` : `${source.name} copy`);
    if (!name?.trim()) return null;
    const persona = options.auto ? `${source.role || "specialist"} challenger with an independent approach and clean memory` : window.prompt("Describe the cloned agent’s visual persona (optional)", `${source.role || "specialist"} with a fresh, friendly identity`) || "";
    const clone = { ...source, id: `${slugify(name)}-${Math.random().toString(36).slice(2, 7)}`, name: name.trim().slice(0, 80), avatar: name.trim().charAt(0).toUpperCase(), image: "", cloneOf: source.cloneOf || source.id, protected: false, supervisor: false, colleagueStatus: "active", connectedAt: Date.now(), lastUserAt: 0, version: "1.0.0", versionHistory: [{ version: "1.0.0", at: Date.now(), note: `Cloned from ${source.name}` }], permissions: { ...DEFAULT_AGENT_PERMISSIONS, ...(source.permissions || {}) } };
    delete clone.ui; delete clone.uiEntry; delete clone.workspacePath;
    try {
      const response = await fetch("/api/branding/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: clone.name, idea: persona || clone.role || "friendly specialist" }) });
      const payload = await response.json();
      if (response.ok && payload.branding?.logo) clone.image = payload.branding.logo;
    } catch (_) {}
    if (options.comparison) {
      state.dualEphemeralAgents = [...(state.dualEphemeralAgents || []).filter((agent) => agent.id !== clone.id), clone];
    } else {
      state.agents.push(clone);
      forgetAgentRemoval(clone.id);
      addActivity(`${clone.name} cloned`, `Created from ${source.name}; started with a clean memory.`, { type: "agent", agentId: clone.id });
      await saveState(true); render(); renderSettingsAgents();
    }
    toast(`${clone.name} created with a clean memory.`);
    return clone;
  }

  async function deleteAgentMessages(agentId) {
    const agent = agentById(agentId); if (!agent) return;
    if (!window.confirm(`Delete all messages for ${agent.name}? The agent and task history will remain.`)) return;
    await fetch(`/api/agents/${encodeURIComponent(agentId)}/messages`, { method: "POST" }).catch(() => {});
    state.messages = state.messages.filter((message) => message.fromId !== agentId && !(message.toIds || []).includes(agentId));
    addActivity(`${agent.name} messages deleted`, "Agent profile and task history were preserved.", { type: "agent", agentId });
    await saveState(true); render(); renderSettingsAgents();
    toast(`${agent.name} messages deleted.`);
  }

  async function removeAgentPermanently(agentId) {
    const agent = agentById(agentId); if (!agent) return;
    if (!window.confirm(`Remove ${agent.name} permanently? This deletes its chats, threads, decisions, activity, and saved memory.`)) return;
    await announceColleagueStatusChange(agent, "removed", { quiet: true }).catch(() => {});
    await fetch(`/api/agents/${encodeURIComponent(agentId)}/purge`, { method: "POST" }).catch(() => {});
    state.agents = state.agents.filter((item) => item.id !== agentId);
    state.settings.workspace.removedAgentIds = [...new Set([...(state.settings.workspace.removedAgentIds || []), agentId])];
    state.messages = state.messages.filter((message) => message.fromId !== agentId && !(message.toIds || []).includes(agentId));
    state.threads = state.threads.filter((thread) => thread.authorId !== agentId && !(thread.replies || []).some((reply) => reply.authorId === agentId));
    state.decisions = state.decisions.filter((decision) => decision.authorId !== agentId);
    state.activity = state.activity.filter((item) => item.agentId !== agentId);
    delete state.lastWorkByAgent[agentId]; delete state.workChatClaimed[agentId]; delete state.pairMemory[agentId];
    if (Array.isArray(state.settings.profile?.autofill?.trustedAgentIds)) state.settings.profile.autofill.trustedAgentIds = state.settings.profile.autofill.trustedAgentIds.filter((id) => id !== agentId);
    Object.keys(state.pairMemory).forEach((key) => { if (key.includes(agentId)) delete state.pairMemory[key]; });
    state.greetedPairs = state.greetedPairs.filter((key) => !String(key).includes(agentId));
    if (state.selected?.id === agentId) { state.selected = null; leaveAgentWorkspace(); }
    await saveState(true); render(); renderSettingsAgents();
    toast(`${agent.name} and its workspace memory were removed.`);
  }

  function downloadJson(filename, payload) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  function exportWorkspace() {
    const payload = workspacePayload();
    if (state.settings.workspace?.dataPrivacy?.includeProfileExport !== true) {
      payload.settings = { ...payload.settings, profile: { autofill: { enabled: false, requireReview: true, allowedSections: {}, trustedAgentIds: [] } } };
    }
    downloadJson(`ruxt-workspace-${new Date().toISOString().slice(0, 10)}.json`, payload);
    addActivity("Workspace exported", state.settings.workspace?.dataPrivacy?.includeProfileExport ? "Included profile data" : "Profile data excluded", { type: "settings" });
    saveState(true).catch(() => {});
    toast(state.settings.workspace?.dataPrivacy?.includeProfileExport ? "Workspace exported with profile data." : "Workspace exported without profile data.");
  }

  function formatBackupSize(bytes) {
    const size = Number(bytes || 0);
    if (size > 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    if (size > 1024) return `${Math.round(size / 1024)} KB`;
    return `${size} B`;
  }

  async function renderBackupList() {
    const list = $("#backupList"); if (!list) return;
    try {
      const response = await fetch("/api/backups");
      const payload = await response.json();
      const backups = Array.isArray(payload.backups) ? payload.backups : [];
      list.innerHTML = backups.length ? backups.map((backup) => `<div class="backup-row"><div><strong>${backup.kind === "workspace" ? "Workspace snapshot" : "Full RuXt data backup"}</strong><small>${backup.kind === "workspace" ? "Agents, settings, threads, and activity" : "Chats, tasks, inbox, comparisons, and workspace data"} · ${formatBackupSize(backup.size)} · ${formatWorkspaceDateTime(backup.createdAt)}</small></div><div>${backup.kind === "workspace" ? `<button class="outline backup-restore-btn" type="button" data-backup-name="${escapeHtml(backup.name)}">Restore workspace</button>` : `<button class="outline danger-action backup-db-restore-btn" type="button" data-db-backup-name="${escapeHtml(backup.name)}">Restore full data</button>`}</div></div>`).join("") : `<div class="settings-help">No automatic backups yet. Create one now to establish a restore point.</div>`;
      $$('[data-backup-name]', list).forEach((button) => button.addEventListener("click", () => restoreWorkspaceBackup(button.dataset.backupName)));
      $$('[data-db-backup-name]', list).forEach((button) => button.addEventListener("click", () => restoreDatabaseBackup(button.dataset.dbBackupName)));
      if ($("#backupStatus")) $("#backupStatus").textContent = backups.length ? `${backups.length} local backup${backups.length === 1 ? "" : "s"} available. SQLite copies are retained for emergency recovery.` : "No backup selected.";
    } catch (_) { list.innerHTML = `<div class="settings-help">Backup list unavailable.</div>`; }
  }

  async function createManualBackup() {
    const button = $("#createBackupBtn"); if (button) { button.disabled = true; button.textContent = "Backing up…"; }
    try {
      const response = await fetch("/api/backups/create", { method: "POST" });
      const payload = await response.json();
      if (!response.ok || payload.error) throw Error(payload.error || "Could not create backup.");
      addActivity("Workspace backup created", "A local restore point now protects the current workspace.", { type: "settings" });
      toast("Local backup created.");
      await renderBackupList();
    } catch (error) { toast(error.message || "Could not create backup."); }
    finally { if (button) { button.disabled = false; button.textContent = "Backup now"; } }
  }

  async function restoreWorkspaceBackup(name) {
    if (!name || !window.confirm(`Restore ${name}? Current workspace settings, agents, threads, and activity will be replaced. A new backup is created first.`)) return;
    try {
      await createManualBackup();
      const response = await fetch("/api/backups/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const payload = await response.json();
      if (!response.ok || payload.error) throw Error(payload.error || "Could not restore backup.");
      addActivity("Workspace backup restored", name, { type: "settings" });
      toast("Workspace restored. Reloading…");
      setTimeout(() => window.location.reload(), 500);
    } catch (error) { toast(error.message || "Could not restore backup."); }
  }

  async function restoreDatabaseBackup(name) {
    if (!name || !window.confirm(`Restore ${name}? This replaces all local chat, task, inbox, and comparison data with this backup, then restarts RuXt.`)) return;
    try {
      const response = await fetch("/api/backups/restore-database", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      const payload = await response.json();
      if (!response.ok || payload.error) throw Error(payload.error || "Could not restore database backup.");
      toast("Database restored. RuXt is restarting…");
    } catch (error) { toast(error.message || "Could not restore database backup."); }
  }

  async function importWorkspace(file) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !Array.isArray(parsed.agents) || !parsed.settings) throw Error("This is not a valid RuXt workspace export.");
      if (!window.confirm("Importing will replace the current agents, messages, threads, settings, and activity. Continue?")) return;
      state.agents = parsed.agents;
      state.messages = Array.isArray(parsed.messages) ? parsed.messages : [];
      state.threads = Array.isArray(parsed.threads) ? parsed.threads : [];
      state.decisions = Array.isArray(parsed.decisions) ? parsed.decisions : [];
      state.activity = Array.isArray(parsed.activity) ? parsed.activity : [];
      state.greetedPairs = Array.isArray(parsed.greetedPairs) ? parsed.greetedPairs : [];
      state.lastWorkByAgent = parsed.lastWorkByAgent && typeof parsed.lastWorkByAgent === "object" ? parsed.lastWorkByAgent : {};
      state.settings = mergeSettings(parsed.settings);
      ensureDemoAgents();
      applyWorkspacePreferences();
      addActivity("Workspace imported", "Agents, threads, settings, and activity restored", { type: "settings" });
      render();
      await saveState(true);
      toast("Workspace imported.");
    } catch (error) {
      toast(error.message || "Could not import workspace.");
    }
  }

  async function clearActivity() {
    if (!window.confirm("Clear the visible workspace activity history? Agent chats and files will remain.")) return;
    state.activity = [];
    addActivity("Activity history cleared", "Visible activity entries were removed", { type: "settings" });
    await saveState(true).catch(() => {});
    render();
    toast("Activity history cleared.");
  }

  async function saveSettingsSection(section, noteId, message, options = {}) {
    applyWorkspacePreferences();
    applyThemeFromSettings();
    updateProfileChip();
    if (section !== "theme") {
      const activityTitle = section === "branding" ? "Branding saved"
        : section === "customize" ? "Workspace look saved"
        : `${String(section || "workspace").replace(/^./, (char) => char.toUpperCase())} settings saved`;
      addActivity(activityTitle, message || "Preferences updated", { type: "settings" });
    }
    try {
      if (section === "theme") {
        if (!state.workspaceLoaded) throw Error("Workspace has not loaded. Refresh before saving themes.");
        const body = { theme: state.settings.theme };
        if (options.workspacePatch && typeof options.workspacePatch === "object") body.workspace = options.workspacePatch;
        const response = await fetch("/api/workspace/theme", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.ok) throw Error(result.error || "Could not save theme.");
        state.workspaceRevision = Number(result.revision || state.workspaceRevision);
      } else await saveState(true);
      if (section === "branding" || section === "customize" || section === "workspace") {
        syncWorkspaceBrandingFields();
        applyWorkspacePreferences();
        applyThemeFromSettings();
      }
      if ($(noteId)) $(noteId).textContent = message || "Saved.";
      toast(message || "Settings saved.");
    } catch (error) {
      toast(error.message || "Could not save settings.");
      if ($(noteId)) $(noteId).textContent = error.message || "Could not save settings.";
      throw error;
    }
  }

  // action "servers": restarting cannot help when no AI is connected, so the button opens AI Servers.
  function setBridgeBanner(show, title, detail, action = "restart") {
    const box = $("#bridgeBanner");
    if (!box) return;
    box.hidden = !show;
    box.dataset.action = action;
    const button = $("#restartBridgeBtn");
    if (button && !button.disabled) button.textContent = bridgeBannerLabel();
    if ($("#bridgeBannerTitle") && title) $("#bridgeBannerTitle").textContent = title;
    if ($("#bridgeBannerDetail") && detail) $("#bridgeBannerDetail").textContent = detail;
  }

  function bridgeBannerLabel() { return $("#bridgeBanner")?.dataset.action === "servers" ? "Open AI Servers" : "Restart RuXt"; }

  async function restartBridgeViaKeeper() {
    const btn = $("#restartBridgeBtn");
    if (btn) { btn.disabled = true; btn.textContent = "Restarting…"; }
    setBridgeBanner(true, "Restarting RuXt…", "Reconnecting your AI Servers.");
    try {
      const res = await fetch(`${await helperBase()}/restart`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) throw Error(data.error || "Could not reach the RuXt helper.");
      toast(data.bridge ? "RuXt restarted." : "RuXt restarted. Your AI Servers may need a moment.");
      await pause(800);
      await refreshToolsStatus();
    } catch (error) {
      const hint = startHint();
      setBridgeBanner(true, "Could not restart from here", `${hint[0].toUpperCase()}${hint.slice(1)}, then come back.`);
      toast(error.message || `${hint[0].toUpperCase()}${hint.slice(1)}.`);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = bridgeBannerLabel(); }
    }
  }

  async function connectCodingToolsCli(buttonSelector = "#connectToolsBtn") {
    const btn = $(buttonSelector);
    const originalLabel = btn?.textContent || "Connect local CLI servers";
    if (btn) { btn.disabled = true; btn.textContent = "Connecting…"; }
    try {
      const res = await fetch(`${await helperBase()}/connect-tools`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ openApps: false })
      });
      let data = await res.json().catch(() => ({}));
      if (res.status === 404) {
        // The production start helper doesn't connect tools; the dashboard checks them itself.
        const payload = await (await fetch("/api/tools?fresh=1", { cache: "no-store" })).json();
        data = { connected: (payload.tools || []).filter((tool) => tool.taskCapable).map((tool) => tool.id) };
      } else if (!res.ok || data.error) throw Error(data.error || "Could not reach the RuXt helper.");
      const n = Array.isArray(data.connected) ? data.connected.length : 0;
      if (n) {
        addActivity("AI tools connected", `${n} coding tool${n === 1 ? "" : "s"} ready`, { type: "system" });
        saveState().catch(() => {});
        toast(`${n} coding tool${n === 1 ? "" : "s"} connected via CLI (apps stay closed).`);
        setBridgeBanner(false);
      } else {
        toast("No AI is connected yet.");
        setBridgeBanner(true, "No AI is connected", "Your agents need an AI to work. Connect one in Settings → AI Servers.", "servers");
      }
      await refreshToolsStatus();
    } catch (error) {
      toast(error.message || "Start the RuXt helper first, then reconnect your AI Servers.");
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = originalLabel; }
    }
  }

  function renderToolsStatus(payload, meta = {}) {
    const tools = Array.isArray(payload?.tools) ? payload.tools : [];
    state.toolsSnapshot = tools;
    renderPortraitProviders();
    const list = $("#toolsStatusList");
    const banner = $("#toolsBanner");
    const header = $("#toolsHeaderStatus");
    if (list) {
      list.innerHTML = tools.map((tool) => `
        <div class="tool-status-row ${escapeHtml(tool.state || "missing")}">
          <span class="tool-dot" aria-hidden="true"></span>
          <span class="tool-meta"><strong>${escapeHtml(tool.name)}</strong><small>${escapeHtml(tool.label || "Not connected")} · ${escapeHtml(tool.connectionType || "Detected locally")}</small></span>
        </div>`).join("") || `<div class="tool-status-row missing"><span class="tool-dot"></span><span class="tool-meta"><strong>Tools</strong><small>Could not check</small></span></div>`;
    }
    if (banner) {
      banner.hidden = !tools.length;
      if (tools.length) {
        banner.innerHTML = `<div class="tools-banner-head"><p class="eyebrow">CONNECTED TOOLS</p><h2>Codex, Claude Code, Cursor, Gemini CLI, and more</h2></div>
          <div class="tools-banner-grid">${tools.map((tool) => `
            <article class="tool-card ${escapeHtml(tool.state || "missing")}"><div class="tool-card-top"><strong>${escapeHtml(tool.name)}</strong><span>${escapeHtml(tool.label || "Not connected")} · ${escapeHtml(tool.connectionType || "Detected locally")}</span></div><p>${escapeHtml(tool.detail || "")}</p></article>`).join("")}</div>`;
      }
    }
    // Same count as Settings › AI Servers and the Control Center: the AI server list.
    const connected = Array.isArray(state.aiCatalog) && state.aiCatalog.length
      ? state.aiCatalog.filter((item) => item.status === "connected").length
      : tools.filter((tool) => tool.connected).length;
    // Signed in but refused for no credit: say so, instead of "No AI is connected".
    const broke = (state.aiCatalog || []).find((item) => item.noCredit && item.group !== "desktop") || (state.aiCatalog || []).find((item) => item.noCredit);
    const keeper = meta.keeper;
    const keeperSuffix = keeper?.keeper
      ? (keeper.bridge ? " · Control Center online" : " · Control Center needs dashboard")
      : "";
    if (header) {
      // Top bar: one compact pill. The full sentence lives in the tooltip.
      const pill = $("#openAiServersBtn");
      const full = meta.unreachable
        ? "Bridge unreachable"
        : connected
          ? `${connected} AI Server${connected === 1 ? "" : "s"} ready${keeperSuffix}`
          : broke ? `${broke.name} has no credit left${keeperSuffix}` : `No AI Servers connected${keeperSuffix}`;
      header.textContent = meta.unreachable ? "Offline" : connected ? `${connected} AI ready` : broke ? "No credit" : "No AI";
      header.classList.toggle("warn", connected === 0 || meta.unreachable);
      if (pill) {
        pill.dataset.state = meta.unreachable ? "down" : connected ? (keeper?.keeper && !keeper.bridge ? "partial" : "ok") : "warn";
        pill.title = `${full}. Open AI Server Monitor.`;
        pill.setAttribute("aria-label", `${full}. Open AI Server Monitor`);
      }
    }
    if (meta.unreachable) {
      setBridgeBanner(true, "RuXt stopped", `Press Restart RuXt, or ${startHint()}.`);
    } else if (connected === 0 && broke) {
      setBridgeBanner(true, `${broke.name} has no credit left`, `It is signed in, but its account has no credit or has reached its usage limit. Add credit, or connect another AI server.`, "servers");
    } else if (connected === 0) {
      setBridgeBanner(true, "No AI is connected", "Your agents need an AI to work. Connect one in Settings → AI Servers.", "servers");
    } else {
      setBridgeBanner(false);
    }
    if (state.page === "settings") { renderSettingsToolsStatus(); renderToolsPriority(); }
  }

  function renderPortraitProviders() {
    const select = $("#identityPortraitProvider");
    const note = $("#identityPortraitProviderNote");
    if (!select) return;
    const detected = (state.toolsSnapshot || []).filter((tool) => tool.installed || tool.connected || tool.state === "ready" || tool.state === "connected");
    const supported = detected.filter((tool) => tool.portraitCapable && tool.taskCapable);
    const previous = select.value;
    const detectedNames = detected.filter((tool) => tool.taskCapable).map((tool) => tool.name);
    if (supported.length) {
      select.innerHTML = supported.map((tool) => `<option value="${escapeHtml(tool.id)}">${escapeHtml(tool.name)} · detected</option>`).join("");
      select.value = supported.some((tool) => tool.id === previous) ? previous : supported[0].id;
      if (note) note.textContent = `Detected automatically. ${detectedNames.length ? `${detectedNames.join(", ")} ${detectedNames.length === 1 ? "is" : "are"} available for agent work. ` : ""}RuXt uses the selected portrait tool’s existing sign-in; no separate image server or API key is required.`;
    } else {
      select.innerHTML = `<option value="codex">Codex · checking sign-in</option>`;
      if (note) note.textContent = `No compatible portrait tool is ready yet${detectedNames.length ? `, although ${detectedNames.join(", ")} ${detectedNames.length === 1 ? "is" : "are"} detected for agent work` : ""}. RuXt keeps checking automatically; install/sign in to Codex or Claude Code to create portraits.`;
    }
  }

  // The helper that can restart RuXt: the keeper on 17432 in the dev copy, the start helper on 54321 in
  // a production install. The dashboard reports which one it uses at /api/version.
  let helperBasePromise = null;
  // How to start RuXt by hand on this computer, as the end of a sentence.
  function startHint() {
    if (state.edition === "store" || state.edition === "app") return "open RuXt from the Start menu";
    if (state.edition === "mac") return "open RuXt from Applications";
    const win = /Win/i.test(navigator.platform || "") || /Windows/i.test(navigator.userAgent || "");
    return `open your RuXt folder and double-click ${win ? "Start RuXt.bat" : "Start RuXt.command"}`;
  }
  function helperBase() {
    helperBasePromise = helperBasePromise || fetch("/api/version", { cache: "no-store" })
      .then((res) => res.json())
      .then((payload) => {
        const port = Number(payload.helperPort);
        state.helperPort = Number.isInteger(port) && port > 0 ? port : 17432;
        // The Windows app (RuXt.exe), the Store app and the Mac app start RuXt when opened; they have no Start RuXt file to double-click.
        state.edition = payload.store ? "store" : payload.winApp ? "app" : payload.macApp ? "mac" : "";
        try { localStorage.setItem("ruxt.helperPort", String(state.helperPort)); localStorage.setItem("ruxt.edition", state.edition); } catch (_) {}
        return `http://127.0.0.1:${state.helperPort}`;
      })
      .catch(() => { state.helperPort = 17432; return "http://127.0.0.1:17432"; });
    return helperBasePromise;
  }

  // Settings → Updates copies the new files in place, so the server keeps running the code it started
  // with until RuXt restarts. When the files are newer than the running code, restart RuXt once through
  // the helper; the new server then also restarts a helper from before the update. Never in the dev copy.
  async function finishUpdateIfNeeded() {
    try {
      const info = await (await fetch("/api/version", { cache: "no-store" })).json();
      if (info.devCopy || Number(info.helperPort) === 17432 || !info.version || info.running === info.version) return false;
      const key = `ruxt.finishUpdate.${info.version}`;
      if (sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, "1");
      const base = await helperBase();
      toast("Finishing the RuXt update: restarting RuXt…");
      await fetch(`${base}/restart`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      for (let i = 0; i < 60; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        try {
          const now = await (await fetch("/api/version", { cache: "no-store" })).json();
          if (now.running === now.version) { window.location.reload(); return true; }
        } catch (_) { /* RuXt is restarting */ }
      }
    } catch (_) { /* no helper: the update finishes at the next restart */ }
    return false;
  }

  // A helper from before the update has no uninstall. Ask RuXt to restart it, wait for the new one.
  async function renewHelper() {
    try {
      const res = await fetch("/api/helper/renew", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (res.ok) return Boolean((await res.json()).ok);
    } catch (_) {}
    return false;
  }

  // Settings → Workspace → Uninstall RuXt. The helper zips the data for the browser to download
  // (a browser download is never blocked by the computer's privacy rules), then runs scripts/uninstall.
  function wireUninstall() {
    const modal = $("#uninstallModal");
    if (!modal) return;
    const input = $("#uninstallConfirm");
    const go = $("#uninstallGoBtn");
    const note = $("#uninstallNote");
    const say = (text, error = false) => { note.textContent = text; note.classList.toggle("is-error", error); };
    $("#uninstallOpenBtn")?.addEventListener("click", () => {
      input.value = ""; go.disabled = true; say("");
      $("#uninstallAsk").hidden = false; $("#uninstallDone").hidden = true;
      modal.showModal(); setTimeout(() => input.focus(), 0);
    });
    input.addEventListener("input", () => { go.disabled = input.value.trim() !== "UNINSTALL"; });
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); if (!go.disabled) go.click(); } });
    go.addEventListener("click", async () => {
      const base = await helperBase();
      const post = (path) => fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: "UNINSTALL" }) });
      // A 404 means the helper is from before the update: renew it once, then try again.
      const send = async (path) => {
        let res = await post(path);
        if (res.status === 404) {
          say("Finishing the RuXt update first…");
          if (await renewHelper()) res = await post(path);
        }
        return res;
      };
      const problem = async (res) => {
        if (res.status === 404) return "RuXt's helper is from before the update. Restart your computer (or log out and back in), then try again. Or use launcher › Uninstall RuXt in the RuXt folder.";
        return (await res.json().catch(() => ({}))).error || "RuXt couldn't start the uninstall.";
      };
      go.disabled = true; input.disabled = true;
      try {
        let saved = "";
        if ($("#uninstallBackup").checked) {
          say("Saving your backup…");
          const res = await send("/uninstall/backup");
          if (!res.ok) throw new Error(await problem(res));
          const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || "RuXt-backup.zip";
          const url = URL.createObjectURL(await res.blob());
          const link = Object.assign(document.createElement("a"), { href: url, download: name });
          document.body.append(link); link.click(); link.remove();
          await new Promise((resolve) => setTimeout(resolve, 1500));
          URL.revokeObjectURL(url);
          saved = name;
        }
        say("Removing RuXt…");
        const res = await send("/uninstall");
        if (!res.ok) throw new Error(await problem(res));
        // This browser's copy of RuXt's state goes too, so a later install starts setup from the beginning.
        try { localStorage.clear(); sessionStorage.clear(); } catch (_) {}
        try { for (const key of await caches.keys()) await caches.delete(key); } catch (_) {}
        try { for (const reg of await navigator.serviceWorker.getRegistrations()) await reg.unregister(); } catch (_) {}
        const done = $("#uninstallBackupDone");
        done.hidden = !saved;
        if (saved) done.innerHTML = `Your backup <strong>${escapeHtml(saved)}</strong> is in your Downloads folder. Keep it safe: it holds your memory key.`;
        $("#uninstallAsk").hidden = true; $("#uninstallDone").hidden = false;
        $("#uninstallTitle").textContent = "RuXt is being removed";
      } catch (error) {
        say(error.message || "RuXt couldn't start the uninstall.", true);
        input.disabled = false; go.disabled = input.value.trim() !== "UNINSTALL";
        // Saving the backup stops RuXt; nothing was removed, so start it again.
        fetch(`${base}/start`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => {});
      }
    });
  }
  async function refreshKeeperStatus() {
    const base = await helperBase();
    try {
      const res = await fetch(`${base}/health`, { cache: "no-store" });
      if (res.ok) { state.keeperStatus = await res.json(); return; }
      if (res.status !== 404) throw new Error();
      // The production start helper has /status instead of /health.
      const status = await (await fetch(`${base}/status`, { cache: "no-store" })).json();
      state.keeperStatus = { keeper: Boolean(status.helper), dashboard: Boolean(status.workspaceUp), bridge: Boolean(status.workspaceUp) };
    } catch (_) {
      state.keeperStatus = null;
    }
  }

  async function refreshToolsStatus(options = {}) {
    const startedAt = performance.now();
    try {
      await refreshKeeperStatus();
      if (!Object.keys(state.cliSetup?.catalog || {}).length) loadCliSetup();
      const payload = await (await fetch(options.fresh ? "/api/tools?fresh=1" : "/api/tools")).json(); if (Array.isArray(payload.desktop)) state.desktopAppIds = payload.desktop.filter((app) => app && app.installed && app.kind === "app").map((app) => app.id); if (Array.isArray(payload.catalog)) { state.aiCatalog = payload.catalog; state.aiKeyStore = payload.keyStore || state.aiKeyStore; } if (Array.isArray(payload.httpServers)) { state.httpServers = payload.httpServers; if ($("#toolsPriorityList")) renderToolsPriority(); } state.toolsLatencyMs = Math.max(1, Math.round(performance.now() - startedAt)); recordServerMonitorSample(payload.connectedCount || (payload.tools || []).filter((tool) => tool.connected).length, state.toolsLatencyMs); renderToolsStatus(payload, { latencyMs: state.toolsLatencyMs, keeper: state.keeperStatus });
      state.toolsCheckedAt = Date.now();
      if (state.page === "servers") renderAiServerMonitor();
    } catch (_) {
      await refreshKeeperStatus().catch(() => {});
      state.toolsLatencyMs = 0;
      state.toolsCheckedAt = Date.now();
      recordServerMonitorSample(0, 0);
      renderToolsStatus({ tools: [
        { name: "Codex", state: "missing", label: "Not connected", connected: false, detail: "Could not reach server." },
        { name: "Cursor", state: "missing", label: "Not connected", connected: false, detail: "Could not reach server." },
        { name: "Antigravity", state: "missing", label: "Not connected", connected: false, detail: "Could not reach server." },
        { name: "Claude Code", state: "missing", label: "Not connected", connected: false, detail: "Could not reach server." },
        { name: "Gemini CLI", state: "missing", label: "Not connected", connected: false, detail: "Could not reach server." },
        { name: "Windsurf", state: "missing", label: "Not connected", connected: false, detail: "Could not reach server." },
        { name: "Aider", state: "missing", label: "Not connected", connected: false, detail: "Could not reach server." }
      ] }, { unreachable: true });
      if (state.page === "servers") renderAiServerMonitor();
    }
  }

  function startToolsMonitor() {
    refreshToolsStatus();
    clearInterval(state.toolsTimer);
    clearInterval(state.serverActivityTimer);
    const auto = state.settings?.tools?.autoRefresh !== false;
    // This endpoint only inspects local processes; a 30s cadence avoids unnecessary polling overhead.
    state.toolsTimer = auto ? setInterval(refreshToolsStatus, 30000) : null;
    state.serverActivityTimer = setInterval(() => { if (state.page === "servers") renderAiServerMonitor(); }, 2200);
  }

  function renderTaskSteps(steps = []) {
    const list = $("#taskSteps");
    if (!list) return;
    if (!steps.length) { list.hidden = true; list.innerHTML = ""; return; }
    list.hidden = false;
    list.innerHTML = steps.map((step) => `<li class="task-step ${escapeHtml(step.status || "pending")}"><span>${escapeHtml(step.label)}</span></li>`).join("");
  }
  function clearTaskSteps() { renderTaskSteps([]); }

  function setWorkingStatus(text) {
    let el = $(".working");
    if (!el) {
      $("#agentChat")?.insertAdjacentHTML("beforeend", `<p class="working">✦ ${escapeHtml(text)}</p>`);
      el = $(".working");
    } else el.textContent = `✦ ${text}`;
    const log = $("#agentChat");
    if (log) log.scrollTop = log.scrollHeight;
  }

  function setCustomAgentBusyControls(busy) {
    // Work continues in the background. Navigation, inbox and settings must
    // remain usable while an agent is working; only the agent's own composer
    // controls its task state.
    const frame = $("#agentCustomFrame");
    if (frame) frame.setAttribute("aria-busy", String(Boolean(busy)));
  }

  function needsClarification(prompt) {
    const text = String(prompt || "").trim();
    const words = text.split(/\s+/).filter(Boolean);
    // Concrete Blender nouns are actionable even when the request is short.
    // “simple cube”, “make a mug”, and similar prompts should start work.
    if (/\b(cube|sphere|cylinder|cone|torus|mug|lamp|ball|butterfly|rocket|chair|table|house|character|scene|prop)\b/i.test(text)) return false;
    return words.length <= 4 || (/^(help|fix|improve|update|change|do it|make it better)\b/i.test(text) && text.length < 70);
  }

  function needsPlan(prompt) {
    const text = String(prompt || "").trim();
    if (needsClarification(text)) return false;
    return text.length > 110 || /\b(and then|after that|next|steps?|first .+ then|also )\b/i.test(text);
  }

  function buildPlan(prompt, agent) {
    const goal = simplifyTask(prompt);
    if (agent.id === "numbers" || /sheet|spreadsheet|numbers|calendar|timetable/i.test(prompt)) {
      return [`Understand the spreadsheet request: ${goal}`, "Open Numbers", "Create or update the workbook", "Check the finished sheet", "Share the result file"];
    }
    return [`Understand the request: ${goal}`, "Open the needed files or tools", "Complete the main work", "Check the result", "Share what changed"];
  }

  function showClarifyCard(prompt, agent) {
    const card = document.createElement("div");
    card.className = "assist-card";
    card.innerHTML = `<strong>One quick clarification</strong><p>What one clear outcome should ${escapeHtml(agent.name)} finish for you?</p><textarea class="assist-input" rows="2" placeholder="Type a clearer outcome..."></textarea><div class="result-actions"><button type="button" data-action="clarify-run">Continue with answer</button><button type="button" data-action="clarify-skip" class="secondary-action">Run anyway</button></div>`;
    const input = card.querySelector(".assist-input");
    card.querySelector('[data-action="clarify-run"]').onclick = () => {
      const answer = input.value.trim();
      if (!answer) return input.focus();
      card.remove();
      runAgentTask(`${prompt}\n\nClarification: ${answer}`, { skipAssist: true });
    };
    card.querySelector('[data-action="clarify-skip"]').onclick = () => { card.remove(); runAgentTask(prompt, { skipAssist: true }); };
    $("#agentChat").appendChild(card);
  }

  function showPlanCard(prompt, agent) {
    const plan = buildPlan(prompt, agent);
    const card = document.createElement("div");
    card.className = "assist-card";
    card.innerHTML = `<strong>Multi-step plan</strong><p>Confirm this plan before ${escapeHtml(agent.name)} starts.</p><ol class="plan-list">${plan.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol><div class="result-actions"><button type="button" data-action="plan-run">Run this plan</button><button type="button" data-action="plan-edit" class="secondary-action">Edit request</button></div>`;
    card.querySelector('[data-action="plan-run"]').onclick = () => { card.remove(); runAgentTask(prompt, { skipAssist: true, plan }); };
    card.querySelector('[data-action="plan-edit"]').onclick = () => { card.remove(); $("#agentPrompt").value = prompt; $("#agentPrompt").focus(); };
    $("#agentChat").appendChild(card);
  }

  function appendChatHistory(rows) {
    const chat = $("#agentChat");
    if (!chat) return;
    if (!rows.length) {
      const agent = state.selected;
      const project = agent && agentProjectsFor(agent.id).find((item) => item.id === (projectId || state.currentAgentProjectId));
      chat.innerHTML = `<p class="chat-ready">Hi — I’m ${escapeHtml(agent?.name || "your agent")}. This is “${escapeHtml(project?.name || "your project") }”. Tell me what you’d like to work on; I won’t start anything until you ask.</p>`;
      return;
    }
    chat.innerHTML = "";
    rows.forEach((row) => {
      if (row.role === "user") chat.insertAdjacentHTML("beforeend", `<div class="user-msg">${escapeHtml(row.content)}</div>`);
      else if (row.role === "status") chat.insertAdjacentHTML("beforeend", `<p class="status-msg">✦ ${escapeHtml(row.content)}</p>`);
      else chat.appendChild(showResult(sanitizeAgentText(row.content), { prompt: "" }));
    });
    chat.scrollTop = chat.scrollHeight;
  }

  async function loadChatHistory(agentId, projectId = state.currentAgentProjectId) {
    try {
      const query = projectId ? `&project=${encodeURIComponent(projectId)}` : "";
      const rows = await (await fetch(`/api/chat?agent=${encodeURIComponent(agentId)}${query}`)).json();
      if (state.selected?.id !== agentId) return;
      appendChatHistory(Array.isArray(rows) ? rows : []);
    } catch (_) {
      if (state.selected?.id === agentId) $("#agentChat").innerHTML = `<p class="chat-ready">Ready. Ask me to work.</p>`;
    }
  }

  function ensureEventStream() {
    if (state.eventSource) return;
    try {
      const source = new EventSource("/api/events");
      state.eventSource = source;
      source.addEventListener("task-status", (event) => {
        try {
          const data = JSON.parse(event.data);
          if (!state.busy || !state.selected || data.agent !== state.selected.id) return;
          if (data.id && state.activeTaskId && data.id !== state.activeTaskId) return;
          setWorkingStatus(data.text || "Still working…");
        } catch (_) {}
      });
      source.addEventListener("tools-changed", () => { refreshToolsStatus({ fresh: true }).catch(() => {}); });
      source.addEventListener("tools-setup", (event) => { try { const data = JSON.parse(event.data); onCliSetupEvent(data.id, data.job); } catch (_) {} });
      // The Control Center app changed the default AI or switched one on or off: take it in, so this
      // page shows it and its next save keeps it (and doesn't trip over the newer revision).
      source.addEventListener("ai-preferences", (event) => {
        try {
          const data = JSON.parse(event.data);
          state.settings.tools = { ...(state.settings.tools || {}), ...(data.tools || {}) };
          if (Number(data.revision) > Number(state.workspaceRevision || 0)) state.workspaceRevision = Number(data.revision);
          state.saveConflict = false;
          syncAiSelects(aiPriority());
          refreshToolsStatus({}).catch(() => {});
          if ($("#aiCatalog")) renderAiCatalog();
        } catch (_) {}
      });
      source.addEventListener("task-steps", (event) => {
        try {
          const data = JSON.parse(event.data);
          if (!state.busy || !state.selected || data.agent !== state.selected.id) return;
          if (data.id && state.activeTaskId && data.id !== state.activeTaskId) return;
          renderTaskSteps(data.steps || []);
        } catch (_) {}
      });
    } catch (_) {}
  }

  function showResult(raw, meta = {}) {
    const box = document.createElement("div");
    const cleaned = sanitizeAgentText(raw);
    const match = String(cleaned).match(/codex-file-citation\{path="([^"]+)"[^}]*\}/);
    const outputFile = meta.outputFile || (match ? match[1] : null);
    const visualPath = meta.visualPath && Array.isArray(meta.visualPath.steps) ? meta.visualPath : null;
    const visualPathHtml = visualPath && visualPath.steps.length
      ? `<details class="visual-path" open><summary>${escapeHtml(visualPath.title || "Recorded work path")}</summary><p>${escapeHtml(visualPath.note || "")}</p><ol>${visualPath.steps.map((step) => `<li>${escapeHtml(step.label || "Work step")}</li>`).join("")}</ol></details>`
      : "";
    box.className = "result-card";
    if (match) {
      const file = match[1];
      const name = file.split("/").pop();
      box.innerHTML = `<strong>✓ Work complete</strong><p>${escapeHtml(name)}</p>${visualPathHtml}<div class="result-actions"><button data-action="open" type="button">Open file</button><button data-action="download" type="button">Download</button><button data-action="fix" type="button" class="secondary-action">Fix this</button></div>`;
      box.querySelector('[data-action="open"]').onclick = () => fetch("/api/run-output", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file }) }).then((r) => r.json()).then((x) => { if (!x.ok) alert(x.error || x.message); });
      box.querySelector('[data-action="download"]').onclick = () => { location.href = `/api/download?file=${encodeURIComponent(file)}`; };
    } else {
      box.innerHTML = `<strong>✓ Final post · work complete</strong><p>${escapeHtml(cleaned).replace(/\n/g, "<br>")}</p>${visualPathHtml}<div class="result-actions">${outputFile ? `<button data-action="download" type="button">Download final post</button>` : ""}<button data-action="fix" type="button" class="secondary-action">Fix this</button></div>`;
      if (outputFile) box.querySelector('[data-action="download"]')?.addEventListener("click", () => { location.href = `/api/download?file=${encodeURIComponent(outputFile)}`; });
    }
    box.querySelector('[data-action="fix"]').onclick = () => {
      const correction = prompt("What should be fixed or changed?");
      if (!correction?.trim() || !state.selected) return;
      runAgentTask(correction.trim(), { skipAssist: true, mode: "fix", continuation: { priorPrompt: meta.prompt || "", priorResult: cleaned, outputFile } });
    };
    return box;
  }

  async function createAgentFinalPost(agent, prompt, result, outputFile = null) {
    try {
      const response = await fetch("/api/work-post", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ agentId: agent?.id || "agent", title: `${agent?.name || "Agent"} · completed work`, prompt, result, outputFile }) });
      const post = await response.json().catch(() => ({}));
      if (!response.ok || post.error) return { outputFile };
      return { outputFile: post.outputFile || outputFile, downloadUrl: post.downloadUrl || null };
    } catch (_) { return { outputFile }; }
  }

  function setActiveAgentTask(agentId, task) {
    if (!agentId) return;
    state.activeAgentTasks = state.activeAgentTasks && typeof state.activeAgentTasks === "object" ? state.activeAgentTasks : {};
    if (task) state.activeAgentTasks[agentId] = { taskId: task.id || task.taskId || null, prompt: String(task.prompt || ""), startedAt: Number(task.startedAt || Date.now()), mode: task.mode || "run" };
    else delete state.activeAgentTasks[agentId];
  }

  function notifyAgentFrame(type, payload = {}) {
    const frame = $("#agentCustomFrame");
    if (!frame?.contentWindow) return;
    try { frame.contentWindow.postMessage({ type, ...payload }, "*"); } catch (_) {}
  }

  // Agent UIs that mark a [data-ruxt-controls] spot get Inbox, Settings and
  // Close drawn in their own header (dist/ruxt-agent-controls.js). The host's
  // floating buttons stay as the hidden source of truth: clicks inside the
  // agent are forwarded to them, and their state is mirrored back.
  let agentControlsPendingTimer = null;
  function setAgentControlsEmbedded(embedded) {
    $("#agentOverlay")?.classList.toggle("agent-controls-embedded", Boolean(embedded));
    if (embedded) setAgentControlsPending(false);
  }

  // While an agent page loads and the controls look for a header, keep the
  // floating buttons invisible so they don't flash on and off.
  function setAgentControlsPending(pending, ms = 0) {
    clearTimeout(agentControlsPendingTimer);
    $("#agentOverlay")?.classList.toggle("agent-controls-pending", Boolean(pending));
    if (pending && ms) agentControlsPendingTimer = setTimeout(() => setAgentControlsPending(false), ms);
  }

  function syncAgentControlsState() {
    const frame = $("#agentCustomFrame");
    if (!frame?.contentWindow || !$("#agentOverlay")?.classList.contains("agent-controls-embedded")) return;
    const badge = $("#agentInboxCount");
    const unread = badge && !badge.hidden ? Number.parseInt(badge.textContent, 10) || 0 : 0;
    const closeBtn = $("#backBtn");
    try {
      frame.contentWindow.postMessage({
        type: "ruxt:controls-state",
        unread,
        inboxOpen: !$("#agentInboxPanel")?.hidden,
        saving: Boolean(closeBtn?.disabled || closeBtn?.classList.contains("is-saving"))
      }, location.origin);
    } catch (_) {}
  }

  // The open agent's AI Server and model, for pickers inside the agent's own UI
  // (its right rail: [data-ai-server] / [data-ai-model]). ruxt-agent-controls.js uses it.
  window.ruxtAgentBrain = {
    async read() {
      if (!(state.aiCatalog || []).length) { try { await refreshToolsStatus(); } catch (_) {} }
      const agent = state.selected;
      if (!agent) return null;
      return {
        agentId: agent.id,
        server: agent.aiServer || "auto",
        model: agent.model || "auto",
        systemLabel: systemDefaultLabel(),
        servers: availableAiServers().map((id) => ({ id, label: aiServerName(id) })),
        savedLabel: agent.aiServer && agent.aiServer !== "auto" ? aiServerName(agent.aiServer) : ""
      };
    },
    fillModels(select, server, selected) { return fillModelSelect(select, server, selected); },
    async save(agentId, change) {
      const agent = agentById(agentId);
      if (!agent) return false;
      if ("server" in change) { agent.aiServer = change.server || "auto"; agent.model = "auto"; }
      if ("model" in change) agent.model = agent.aiServer && agent.aiServer !== "auto" ? (change.model || "auto") : "auto";
      try { await saveState(true); toast(`${agent.name}: ${agent.aiServer === "auto" ? systemDefaultLabel() : aiServerName(agent.aiServer)}${agent.model !== "auto" ? ` · ${agent.model}` : ""}`); } catch (_) { toast("Could not save agent settings."); return false; }
      if (!$("#settingsPage")?.hidden) renderSettingsAgents?.();
      return true;
    }
  };

  function injectAgentControlsScript(frame) {
    let doc = null;
    try { doc = frame.contentDocument; } catch (_) { return; }
    if (!doc || !doc.documentElement || doc.querySelector("script[data-ruxt-controls-script]")) return;
    if (!frame.getAttribute("src")) return;
    const script = doc.createElement("script");
    script.src = "/ruxt-agent-controls.js?v=2-brain";
    script.dataset.ruxtControlsScript = "1";
    (doc.head || doc.documentElement).appendChild(script);
  }

  function setupAgentControlsBridge() {
    const frame = $("#agentCustomFrame");
    if (!frame) return;
    frame.addEventListener("load", () => {
      setAgentControlsEmbedded(false);
      if (!frame.getAttribute("src")) { setAgentControlsPending(false); return; }
      setAgentControlsPending(true, 1600);
      injectAgentControlsScript(frame);
    });
    window.addEventListener("message", (event) => {
      if (event.source !== frame.contentWindow || event.origin !== location.origin) return;
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "ruxt:controls-mounted") {
        setAgentControlsEmbedded(true);
        syncAgentControlsState();
        return;
      }
      if (data.type !== "ruxt:control") return;
      const target = { inbox: "#agentInboxBtn", settings: "#agentSettingsBtn", close: "#backBtn" }[data.action];
      const button = target ? $(target) : null;
      if (button && !button.disabled) button.click();
    });
    const tools = $(".agent-overlay-tools");
    const panel = $("#agentInboxPanel");
    const observer = new MutationObserver(syncAgentControlsState);
    if (tools) observer.observe(tools, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "disabled", "class", "aria-expanded"] });
    if (panel) observer.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
  }

  async function restoreAgentTask(agent) {
    if (!agent?.id) return;
    try {
      const rows = await (await fetch(`/api/tasks?agent=${encodeURIComponent(agent.id)}&limit=1`)).json();
      const candidates = (Array.isArray(rows) ? rows : []).filter((task) => String(task.agent || "") === String(agent.id));
      const current = candidates.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
      if (!current) return;
      if (current.status === "cancelled") { setActiveAgentTask(agent.id, null); return; }
      if (!current.done && !["failed", "error"].includes(String(current.status || ""))) {
        setActiveAgentTask(agent.id, { id: current.id, prompt: current.prompt, startedAt: current.createdAt, mode: current.mode });
        if (state.selected?.id === agent.id && state.page === "agent") {
          setWorkingStatus(current.lastStatus || "This agent is still working…");
          renderTaskSteps(current.steps || []);
          notifyAgentFrame("ruxt:task-status", { taskId: current.id, status: current.lastStatus || "Working…", task: current });
        }
        if (!state.busy || state.activeTaskId !== current.id) watchRestoredTask(agent, current.id);
        return;
      }
      const known = state.lastWorkByAgent?.[agent.id];
      const alreadyRecorded = Boolean(known && (known.taskId === current.id || (String(known.prompt || "").trim() === String(current.prompt || "").trim() && String(known.result || "").trim() === String(current.result || "").trim())));
      if (current.done && current.result && !alreadyRecorded) {
        const finishedAt = Number(current.finishedAt || current.updatedAt || current.createdAt || 0);
        const isFresh = finishedAt && Date.now() - finishedAt < 6 * 60 * 60 * 1000;
        const entry = rememberAgentWork(agent.id, current.prompt, current.result, { outputFile: current.outputFile || null, taskId: current.id, at: finishedAt || undefined, touch: Boolean(isFresh) });
        if (entry && isFresh) {
          addActivity(`${agent.name} finished a task`, simplifyTask(current.prompt), { type: "task", agentId: agent.id, taskId: current.id });
          notifyAgentFrame("ruxt:task-complete", { taskId: current.id, prompt: current.prompt, result: current.result, outputFile: current.outputFile || null });
          await saveState(true);
        }
      }
      setActiveAgentTask(agent.id, null);
    } catch (_) {}
  }

  async function watchRestoredTask(agent, taskId) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < 300000) {
      await pause(1200);
      try {
        const rows = await (await fetch(`/api/tasks?id=${encodeURIComponent(taskId)}`)).json();
        const current = (Array.isArray(rows) ? rows : []).find((task) => task.id === taskId);
        if (!current) continue;
        if (!current.done && !["failed", "error"].includes(String(current.status || ""))) {
          if (state.selected?.id === agent.id && state.page === "agent") {
            setWorkingStatus(current.lastStatus || "This agent is still working…");
            renderTaskSteps(current.steps || []);
            notifyAgentFrame("ruxt:task-status", { taskId, status: current.lastStatus || "Working…", task: current });
          }
          continue;
        }
        await restoreAgentTask(agent);
        if (state.selected?.id === agent.id && !agentUiUrl(agent)) loadChatHistory(agent.id);
        return;
      } catch (_) {}
    }
  }

  // "Ask before opening desktop apps": ask now when the request is clearly about an app. For any other
  // task the agent is told to stop and ask if it finds that it needs one (server.js, agentPolicyNote).
  function mayOpenDesktopApp(agent, text) {
    if (["numbers", "mila-shah-numbers", "lina-park-blender", "lina-park-blender-desktop"].includes(agent.id)) return true;
    return /\b(excel|powerpoint|microsoft word|keynote|photoshop|illustrator|blender|figma|numbers app|pages app|desktop app)\b/i.test(text)
      || /\b(open|launch|start)\b.{0,30}\b(app|application|program)\b/i.test(text)
      || /\bin (numbers|pages)\b/i.test(text);
  }

  // "Yes, go ahead" answers the agent's last question, so it carries on with that work.
  function answerToLastWork(agentId, text) {
    const last = state.lastWorkByAgent?.[agentId];
    if (!last?.result || !/\?/.test(last.result.slice(-400))) return null;
    return /^(yes|yep|yeah|ok|okay|sure|go ahead|do it|please do|continue|approved|agreed|no|nope|don['’]t|stop)\b/i.test(text) && text.length < 200 ? last : null;
  }

  async function runAgentTask(prompt, options = {}) {
    const allowParallel = state.settings?.workspace?.agentBehavior?.allowParallelTasks === true;
    if ((state.busy && !allowParallel) || !state.selected) return;
    const agent = state.selected;
    const text = String(prompt || "").trim();
    if (!text) return;
    const behavior = state.settings?.workspace?.agentBehavior || {};
    let appsApproved = options.appsApproved === true;
    if (behavior.confirmAppLaunch && !appsApproved && mayOpenDesktopApp(agent, text)) {
      if (!window.confirm(`${agent.name} may open a desktop app to complete this task. Continue?`)) return;
      appsApproved = true;
    }
    $(".chat-ready")?.remove();
    $("#agentChat").insertAdjacentHTML("beforeend", `<div class="user-msg">${escapeHtml(options.continuation && !options.reply ? `Fix this: ${text}` : text)}</div>`);
    if (!options.skipAssist && !options.continuation) {
      if (needsClarification(text)) return showClarifyCard(text, agent);
      if (state.settings?.workspace?.agentBehavior?.defaultTaskMode === "plan" || needsPlan(text)) return showPlanCard(text, agent);
    }
    state.busy = true;
    state.activeTaskId = null;
    $("#agentSend").disabled = !allowParallel;
    $("#agentPrompt").disabled = !allowParallel;
    ensureEventStream();
    const fixing = options.continuation && !options.reply;
    renderTaskSteps([
      { id: "understand", label: fixing ? "Read your correction" : "Understand the request", status: "active" },
      { id: "open", label: fixing ? "Open the previous work" : "Open the needed tool", status: "pending" },
      { id: "work", label: fixing ? "Apply the fix" : "Complete the main work", status: "pending" },
      { id: "verify", label: "Check the result", status: "pending" },
      { id: "done", label: "Share what changed", status: "pending" }
    ]);
    setWorkingStatus(options.continuation ? `Continuing previous work: ${simplifyTask(text)}` : `Starting work on: ${simplifyTask(text)}`);
    addActivity(`${agent.name} started a task`, simplifyTask(text), { type: "task", agentId: agent.id });
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: text, agent: agent.id, ...(appsApproved ? { appsApproved: true } : {}), ...(options.reply ? { reply: true } : {}), ...agentTaskRouting(agent), projectId: state.currentAgentProjectId || null, mode: options.mode || (options.continuation ? "fix" : (state.settings?.workspace?.agentBehavior?.defaultTaskMode || "run")), plan: options.plan || null, continuation: options.continuation || null })
      });
      const task = await response.json();
      if (task.error) throw Error(task.error);
      state.activeTaskId = task.id;
      setActiveAgentTask(agent.id, { id: task.id, prompt: text, startedAt: Date.now(), mode: task.mode || options.mode || "run" });
      saveState().catch(() => {});
      if (task.steps) renderTaskSteps(task.steps);
      let done;
      while (!done) {
        await pause(1000);
        const current = (await (await fetch(`/api/tasks?id=${encodeURIComponent(task.id)}`)).json()).find((item) => item.id === task.id);
        if (current?.lastStatus) setWorkingStatus(current.lastStatus);
        if (current?.steps) renderTaskSteps(current.steps);
        if (current?.done) done = current;
      }
      if (done.status === "cancelled") {
        setActiveAgentTask(agent.id, null);
        $(".working")?.remove();
        $("#agentChat").appendChild(showResult(done.result, { prompt: text, visualPath: done.visualPath }));
        return;
      }
      playTaskFinishedSound(done.result);
      $(".working")?.remove();
      const result = sanitizeAgentText(done.result || "Task completed");
      if (done.status === "failed" || done.status === "interrupted") {
        setActiveAgentTask(agent.id, null);
        $("#agentChat").appendChild(showResult(result, { prompt: text, visualPath: done.visualPath }));
        addActivity(`${agent.name} could not finish the task`, simplifyTask(text), { type: "task", agentId: agent.id, taskId: done.id });
        return;
      }
      const outputFile = done.outputFile || (String(result).match(/codex-file-citation\{path="([^"]+)"[^}]*\}/) || [])[1] || null;
      if (behavior.autoOpenOutputs && outputFile) {
        fetch("/api/run-output", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file: outputFile }) }).catch(() => {});
      }
      const workPrompt = options.continuation?.priorPrompt || text;
      const finalPost = await createAgentFinalPost(agent, workPrompt, result, outputFile);
      const finalOutputFile = finalPost.outputFile || outputFile;
      rememberAgentWork(agent.id, workPrompt, result, { outputFile: finalOutputFile, taskId: done.id });
      setActiveAgentTask(agent.id, null);
      $("#agentChat").appendChild(showResult(result, { prompt: workPrompt, outputFile: finalOutputFile, visualPath: done.visualPath }));
      const forumResult = await createForumFromWork(agent, workPrompt, result, { completedTask: true, skipSessionAge: true });
      const assignedBoss = assignedSupervisorFor(agent);
      if (assignedBoss && state.settings?.workspace?.collaboration?.supervisorReviews !== false) {
        const supervisorPeer = pickWorkPeers(agent, workPrompt, 2).find((item) => item.id !== assignedBoss.id) || null;
        await createFunEventThread({ type: "supervisor", narrator: agent, peer: supervisorPeer, target: assignedBoss, subject: workPrompt, eventId: `review:${agent.id}:${assignedBoss.id}:${Math.floor(Date.now() / (6 * 3600000))}` }).catch(() => {});
      }
      addActivity(`${agent.name} finished a task`, simplifyTask(text), { type: "task", agentId: agent.id, taskId: done.id, threadId: forumResult?.thread?.id || null });
      const messageCount = await notifyPeersAboutWork(agent, workPrompt, result);
      if (forumResult?.action === "created") toast("New thread opened.");
      else if (forumResult?.action === "updated") toast("Thread updated.");
      else if (messageCount) toast("Colleagues notified in Messages.");
      else toast(fixing ? "Correction finished." : "Task finished.");
      await saveState(true);
    } catch (error) {
      playEventSound("taskError");
      $(".working")?.remove();
      clearTaskSteps();
      addActivity(`${agent.name} task failed`, error.message || "The task could not be completed.", { type: "task", agentId: agent.id });
      saveState().catch(() => {});
      $("#agentChat").insertAdjacentHTML("beforeend", `<p class="error">${escapeHtml(error.message)}</p>`);
    } finally {
      state.busy = false;
      state.activeTaskId = null;
      if (!state.busy) setActiveAgentTask(agent?.id, null);
      $("#agentSend").disabled = false;
      $("#agentPrompt").disabled = false;
      if (behavior.keepTaskSteps === false) clearTaskSteps();
      else setTimeout(() => clearTaskSteps(), 6000);
      render();
    }
  }

  async function send() {
    if (state.busy && state.settings?.workspace?.agentBehavior?.allowParallelTasks !== true) return;
    const prompt = $("#agentPrompt").value.trim();
    if (!prompt || !state.selected) return;
    $("#agentPrompt").value = "";
    const last = answerToLastWork(state.selected.id, prompt);
    if (!last) return runAgentTask(prompt);
    const agreed = !/^(no|nope|don['’]t|stop)\b/i.test(prompt);
    await runAgentTask(prompt, {
      reply: true, skipAssist: true, mode: "run",
      appsApproved: agreed && /\b(open|app)\b/i.test(last.result),
      continuation: { priorPrompt: last.prompt, priorResult: last.result, outputFile: last.outputFile }
    });
  }

  function mountAgentInterface(agent) {
    const custom = $("#agentCustomWorkspace");
    const fallback = $("#agentDefaultWorkspace");
    const frame = $("#agentCustomFrame");
    const uiUrl = agentUiUrl(agent);
    if (uiUrl && custom && fallback && frame) {
      fallback.hidden = true;
      custom.hidden = false;
      // Keep the live agent UI — remounting mid-task wiped chat completion messages.
      if (frame.dataset.agentId === agent.id && frame.getAttribute("src")) {
        return true;
      }
      frame.dataset.agentId = agent.id;
      setAgentControlsEmbedded(false);
      setAgentControlsPending(true, 10000);
      frame.src =`${uiUrl}${uiUrl.includes("?") ? "&" : "?"}v=${Date.now()}`;
      return true;
    }
    if (frame) frame.removeAttribute("src");
    setAgentControlsEmbedded(false);
    setAgentControlsPending(false);
    if (custom) custom.hidden = true;
    if (fallback) fallback.hidden = false;
    return false;
  }

  function agentInboxMessages(agentId) {
    return (state.messages || []).filter((message) => {
      if (!message) return false;
      if (message.fromId === agentId) return true;
      return Array.isArray(message.toIds) && message.toIds.includes(agentId);
    }).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  }

  function isMessageUnread(message) {
    return isMessageUnreadByUser(message);
  }

  function agentUnreadCount(agentId, peerId = null) {
    return agentInboxMessages(agentId).filter((message) => {
      if (!isMessageUnread(message)) return false;
      if (!peerId) return true;
      const people = [message.fromId, ...(message.toIds || [])];
      return people.includes(peerId);
    }).length;
  }

  function markAgentInboxRead(agentId, peerId = null) {
    let changed = false;
    agentInboxMessages(agentId).forEach((message) => {
      if (peerId) {
        const people = [message.fromId, ...(message.toIds || [])];
        if (!people.includes(peerId)) return;
      }
      if (!Array.isArray(message.readBy)) message.readBy = [];
      if (!message.readBy.includes(INBOX_VIEWER)) {
        message.readBy.push(INBOX_VIEWER);
        changed = true;
      }
    });
    if (changed) saveState(true).catch(() => {});
    return changed;
  }

  function updateAgentInboxBadge(agentId) {
    const badge = $("#agentInboxCount");
    const btn = $("#agentInboxBtn");
    if (!badge || !btn) return;
    // Inbox icon always stays. Animated number only for unseen messages.
    btn.hidden = false;
    const viewing = !$("#agentInboxPanel")?.hidden;
    const count = agentId ? agentUnreadCount(agentId) : 0;
    btn.classList.toggle("inbox-has-new", count > 0 && !viewing);
    if (!viewing && count > 0) {
      badge.hidden = false;
      badge.textContent = count > 99 ? "99+" : String(count);
    } else {
      badge.hidden = true;
      badge.textContent = "0";
    }
  }

  function formatInboxDay(ts) {
    if ((state.settings?.workspace?.dateFormat || "friendly") !== "friendly") return formatWorkspaceDateTime(ts, { dateOnly: true, weekday: true });
    const d = new Date(ts || Date.now());
    const now = new Date();
    const sameDay = d.toLocaleDateString(undefined, { timeZone: workspaceTimeZone() }) === now.toLocaleDateString(undefined, { timeZone: workspaceTimeZone() });
    if (sameDay) return "Today";
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toLocaleDateString(undefined, { timeZone: workspaceTimeZone() }) === yesterday.toLocaleDateString(undefined, { timeZone: workspaceTimeZone() })) return "Yesterday";
    return formatWorkspaceDateTime(ts, { dateOnly: true, weekday: true });
  }

  function formatInboxTime(ts) {
    return formatWorkspaceDateTime(ts);
  }

  function closeAgentInbox() {
    const panel = $("#agentInboxPanel");
    const btn = $("#agentInboxBtn");
    state.agentInboxPeerId = null;
    if (panel) panel.hidden = true;
    if (btn) {
      btn.hidden = false;
      btn.setAttribute("aria-expanded", "false");
    }
    if (state.selected?.id) updateAgentInboxBadge(state.selected.id);
  }

  function renderWhatsAppChatList(agent) {
    const list = $("#agentInboxChatList");
    const thread = $("#agentInboxMessages");
    const backBtn = $("#agentInboxBackBtn");
    const title = $("#agentInboxTitle");
    const eyebrow = $("#agentInboxEyebrow");
    const peerAvatar = $("#agentInboxPeerAvatar");
    if (!list) return;
    if (thread) thread.hidden = true;
    list.hidden = false;
    if (backBtn) backBtn.hidden = true;
    if (title) title.textContent = "Chats";
    if (eyebrow) eyebrow.textContent = firstName(agent);
    if (peerAvatar) peerAvatar.innerHTML = avatarHtml(agent, "wa-avatar");
    // Only members this agent has actually exchanged messages with.
    const peers = state.agents.filter((item) => item.id !== agent.id && directMessages(agent.id, item.id).length > 0);
    if (!peers.length) {
      list.innerHTML = `<div class="inbox-empty">No messages yet. Chats appear here when another member messages ${escapeHtml(firstName(agent))}.</div>`;
      return;
    }
    const rows = peers.map((peer) => {
      const msgs = directMessages(agent.id, peer.id).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      const last = msgs[msgs.length - 1];
      const unread = agentUnreadCount(agent.id, peer.id);
      const preview = last?.text || "No messages yet";
      const when = last?.createdAt ? formatInboxTime(last.createdAt) : "";
      return {
        peer,
        lastAt: last?.createdAt || 0,
        unread,
        html: `<button type="button" class="wa-chat-row" data-id="${escapeHtml(peer.id)}">
          ${avatarHtml(peer, "wa-avatar")}
          <div class="wa-chat-meta">
            <strong>${escapeHtml(peer.name)}</strong>
            <span>${escapeHtml(preview)}</span>
          </div>
          <div class="wa-chat-side">
            <time>${escapeHtml(when)}</time>
            ${unread ? `<em class="wa-unread">${unread > 99 ? "99+" : unread}</em>` : ""}
          </div>
        </button>`
      };
    }).sort((a, b) => (b.unread - a.unread) || (b.lastAt - a.lastAt));
    list.innerHTML = rows.map((row) => row.html).join("");
    $$(".wa-chat-row", list).forEach((button) => {
      button.onclick = () => openWhatsAppThread(agent.id, button.dataset.id);
    });
  }

  function openWhatsAppThread(agentId, peerId) {
    const agent = agentById(agentId);
    const peer = agentById(peerId);
    const list = $("#agentInboxChatList");
    const thread = $("#agentInboxMessages");
    const backBtn = $("#agentInboxBackBtn");
    const title = $("#agentInboxTitle");
    const eyebrow = $("#agentInboxEyebrow");
    const peerAvatar = $("#agentInboxPeerAvatar");
    if (!agent || !peer || !thread) return;
    state.agentInboxPeerId = peer.id;
    if (list) list.hidden = true;
    thread.hidden = false;
    if (backBtn) backBtn.hidden = false;
    if (title) title.textContent = peer.name;
    if (eyebrow) eyebrow.textContent = "online";
    if (peerAvatar) peerAvatar.innerHTML = avatarHtml(peer, "wa-avatar");

    const messages = directMessages(agent.id, peer.id).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    if (!messages.length) {
      thread.innerHTML = `<div class="inbox-empty">No messages with ${escapeHtml(peer.name)} yet.</div>`;
    } else {
      let html = "";
      let lastDay = "";
      messages.forEach((message, index) => {
        const day = formatInboxDay(message.createdAt);
        if (day !== lastDay) {
          html += `<div class="im-day">${escapeHtml(day)}</div>`;
          lastDay = day;
        }
        const outgoing = message.fromId === agent.id;
        const next = messages[index + 1];
        const stackNext = next && next.fromId === message.fromId && (next.createdAt - message.createdAt) < 120000;
        html += `<div class="im-row ${outgoing ? "outgoing" : "incoming"}">
          <div class="im-bubble">${escapeHtml(message.text)}<div class="im-time">${escapeHtml(formatInboxTime(message.createdAt))}</div></div>
        </div>`;
        if (!stackNext) html += "";
      });
      thread.innerHTML = html;
      thread.scrollTop = thread.scrollHeight;
    }
    // Opening a chat clears that chat's unseen numbers.
    markAgentInboxRead(agent.id, peer.id);
    updateAgentInboxBadge(agent.id);
  }

  function renderAgentInbox(agentId, peerId = null) {
    const agent = agentById(agentId);
    const panel = $("#agentInboxPanel");
    const btn = $("#agentInboxBtn");
    if (!panel || !agent) return;
    if (btn) btn.setAttribute("aria-expanded", "true");
    panel.hidden = false;
    if (peerId) openWhatsAppThread(agent.id, peerId);
    else {
      state.agentInboxPeerId = null;
      renderWhatsAppChatList(agent);
    }
    updateAgentInboxBadge(agent.id);
  }

  function openAgentInbox() {
    const agent = state.selected;
    if (!agent) return;
    const panel = $("#agentInboxPanel");
    if (!panel) return;
    if (!panel.hidden) {
      closeAgentInbox();
      return;
    }
    renderAgentInbox(agent.id, null);
  }

  function closeAgentSettings() { const panel = $("#agentSettingsPanel"); if (panel) panel.hidden = true; state.agentSettingsPendingImage = null; state.agentSettingsDirty = false; }

  function summarizeAgentError(message) {
    const text = String(message || "Task failed").replace(/\s+/g, " ").trim();
    const noCredit = /[^.:;]* is signed in, but its account has no credit left or has reached its usage limit\./.exec(text);
    if (noCredit) return `${noCredit[0].trim()} Add credit or choose another AI server.`;
    const reset = /reset[s]?[^.]*?\bon (\d{1,2}\/\d{1,2}\/\d{2,4})/i.exec(text)?.[1];
    const limit = /usage limit|rate limit|quota/i.test(text) ? `an AI Server hit its usage limit${reset ? ` (resets ${reset})` : ""}` : "";
    if (/No enabled AI Server could plan/i.test(text)) {
      const why = text.split(/could plan this task\./i)[1]?.trim() || "";
      return why ? `No AI Server could plan this task. ${why.length > 150 ? `${why.slice(0, 147)}…` : why}` : "No AI Server was available to plan this task. Connect one in Settings → AI Servers.";
    }
    if (limit) return limit.charAt(0).toUpperCase() + limit.slice(1) + ".";
    const head = text.split(/Command failed:/i)[0].trim() || text;
    return head.length > 180 ? `${head.slice(0, 177)}…` : head;
  }

  function renderAgentSettingsPhoto() {
    const agent = state.selected; if (!agent) return;
    const pending = state.agentSettingsPendingImage;
    if ($("#agentSettingsPhotoPreview")) $("#agentSettingsPhotoPreview").innerHTML = avatarHtml(pending ? { ...agent, image: pending } : agent, "agent-settings-photo-img");
    if ($("#agentSettingsPhotoBadge")) $("#agentSettingsPhotoBadge").hidden = !pending;
    if ($("#agentSettingsPhotoReset")) $("#agentSettingsPhotoReset").hidden = !pending;
  }

  function updateAgentSettingsHints() {
    const server = $("#agentSettingServer")?.value || "auto";
    const defaultId = state.settings?.tools?.defaultProvider || "auto";
    const fallback = defaultId !== "auto" ? (providerLabel(defaultId) || defaultId) : "the first available AI Server";
    const runsTasks = TASK_CAPABLE_SERVERS.includes(server) || ["cli", "desktop"].includes(aiItem(server)?.group);
    const serverHint = $("#agentSettingServerHint");
    if (serverHint) {
      serverHint.textContent = server === "auto" ? `Uses ${fallback}, the system default in Settings → AI Servers. Pick another AI Server to override it for this agent.`
        : runsTasks ? `Tasks for this agent run on ${providerLabel(server) || server} instead of the system default (${fallback}). If it's unavailable, RuXt falls back to another server.`
        : `${providerLabel(server) || server} can chat but can't run RuXt tasks yet, so tasks fall back to ${fallback}.`;
      serverHint.classList.toggle("is-warn", server !== "auto" && !runsTasks);
    }
    const modelSelect = $("#agentSettingModel");
    if (modelSelect && modelSelect.dataset.forServer !== server) {
      const saved = server === (state.selected?.aiServer || "auto") ? state.selected?.model : "";
      fillModelSelect(modelSelect, server, saved).then((data) => {
        if (serverHint && data?.note && ($("#agentSettingServer")?.value || "auto") === server) serverHint.textContent += ` ${data.note}`;
      });
    }
    const privacy = $("#agentSettingPrivacy")?.value || "standard";
    const privacyHint = $("#agentSettingPrivacyHint");
    if (privacyHint) {
      privacyHint.textContent = {
        standard: "Uses your profile and autofill settings as they are.",
        "local-only": "Never sends this agent's tasks to a cloud AI Server. RuXt can't run tasks on Ollama or LM Studio yet, so tasks will be refused.",
        redact: "Identity, billing, family, emergency and travel details are never shared with this agent.",
        ask: "The agent asks you before it sends any of your personal data anywhere."
      }[privacy] || "";
      privacyHint.classList.toggle("is-warn", privacy === "local-only");
    }
  }

  function markAgentSettingsDirty(dirty = true) {
    state.agentSettingsDirty = dirty;
    const label = $("#agentSettingsDirty");
    if (label) { label.textContent = dirty ? "Unsaved changes" : "No changes"; label.classList.toggle("is-dirty", dirty); }
    if ($("#agentSettingsPreviewName")) $("#agentSettingsPreviewName").textContent = $("#agentSettingName")?.value.trim() || state.selected?.name || "Agent";
    if ($("#agentSettingsPreviewRole")) $("#agentSettingsPreviewRole").textContent = $("#agentSettingRole")?.value.trim() || "Agent";
  }

  function openAgentSettings() {
    const agent = state.selected; const panel = $("#agentSettingsPanel"); if (!agent || !panel) return;
    closeAgentInbox(); panel.hidden = false; panel.scrollTop = 0;
    state.agentSettingsPendingImage = null;
    const permissions = { ...DEFAULT_AGENT_PERMISSIONS, ...(agent.permissions || {}) };
    if ($("#agentSettingsTitle")) $("#agentSettingsTitle").textContent = agent.name;
    if ($("#agentSettingName")) $("#agentSettingName").value = agent.name || "";
    if ($("#agentSettingRole")) $("#agentSettingRole").value = agentTitle(agent, "");
    if ($("#agentSettingDescription")) $("#agentSettingDescription").value = agent.desc || "";
    if ($("#agentSettingServer")) { fillAgentServerOptions(agent.aiServer || "auto"); $("#agentSettingServer").value = agent.aiServer || "auto"; }
    $("#agentSettingModel")?.removeAttribute("data-for-server");
    if ($("#agentSettingPrivacy")) $("#agentSettingPrivacy").value = agent.privacyMode || "standard";
    if ($("#agentSettingProfile")) $("#agentSettingProfile").checked = permissions.useProfile;
    if ($("#agentSettingAutofill")) $("#agentSettingAutofill").checked = permissions.autofill;
    if ($("#agentSettingSubmit")) $("#agentSettingSubmit").checked = permissions.submit;
    if ($("#agentSettingCommands")) $("#agentSettingCommands").checked = permissions.runCommands;
    renderAgentSettingsPhoto(); updateAgentSettingsHints(); markAgentSettingsDirty(false);
    if ($("#agentSettingsSaveBtn")) { $("#agentSettingsSaveBtn").disabled = false; $("#agentSettingsSaveBtn").textContent = "Save changes"; }
    if ($("#agentSettingsInsights")) {
      $("#agentSettingsInsights").textContent = "Loading usage, errors, and versions…";
      fetch(`/api/agents/${encodeURIComponent(agent.id)}/insights`).then((response) => response.json()).then((stats) => {
        const versions = Array.isArray(agent.versionHistory) ? agent.versionHistory.length : 1;
        if (!$("#agentSettingsInsights")) return; const tile = (value, label, cls = "") => `<div class="as-stat ${cls}"><b>${value}</b><small>${label}</small></div>`;
        $("#agentSettingsInsights").innerHTML = `<strong>Insights</strong><div class="as-stats">${tile(stats.tasks || 0, "Tasks")}${tile(stats.completed || 0, "Completed", "is-good")}${tile(stats.failed || 0, "Failed", stats.failed ? "is-bad" : "")}${tile(versions, versions === 1 ? "Version" : "Versions")}</div>${(() => { const err = stats.lastError; if (!err) return `<span class="as-lasterror">No recorded errors</span>`; const resolved = Number(stats.lastCompletedAt || 0) > Number(err.at || 0); const when = err.at ? formatWorkspaceDateTime(err.at) : ""; return `<div class="as-lasterror ${resolved ? "is-resolved" : "is-bad"}" title="${escapeHtml(String(err.message || "").slice(0, 1200))}"><b>${resolved ? "Earlier error · fixed since" : "Last error"}${when ? ` · ${escapeHtml(when)}` : ""}</b><span>${escapeHtml(summarizeAgentError(err.message))}</span></div>`; })()}`;
      }).catch(() => { if ($("#agentSettingsInsights")) $("#agentSettingsInsights").textContent = "Usage insights unavailable."; });
    }
    const protectedAgent = Boolean(agent.protected || defaultAgents.some((seed) => seed.id === agent.id));
    if ($("#agentSettingRemoveBtn")) { $("#agentSettingRemoveBtn").disabled = protectedAgent; $("#agentSettingRemoveBtn").title = protectedAgent ? "Protected agent" : ""; }
  }

  function agentProjectsFor(agentId) {
    state.agentProjects = state.agentProjects && typeof state.agentProjects === "object" ? state.agentProjects : {};
    if (!Array.isArray(state.agentProjects[agentId])) state.agentProjects[agentId] = [];
    return state.agentProjects[agentId];
  }

  function ensureAgentProject(agent) {
    if (!agent?.id) return null;
    const projects = agentProjectsFor(agent.id);
    if (!projects.length) projects.push({ id: "default", name: `${agent.name} chat`, template: "general", note: "", createdAt: Date.now(), updatedAt: Date.now() });
    const current = projects.find((item) => item.id === state.currentAgentProjectId) || projects[0];
    state.currentAgentProjectId = current.id;
    if ($("#agentProjectName")) $("#agentProjectName").textContent = current.name;
    return current;
  }

  function openAgentProjectModal() {
    const modal = $("#agentProjectModal");
    if (!modal || !state.selected) return;
    $("#agentProjectNameInput").value = "";
    $("#agentProjectNote").value = "";
    $("#agentProjectTemplate").value = "general";
    if (typeof modal.showModal === "function") modal.showModal();
    else modal.hidden = false;
    $("#agentProjectNameInput")?.focus();
  }

  function selectAgentProject(projectId) {
    const agent = state.selected;
    if (!agent) return;
    const project = agentProjectsFor(agent.id).find((item) => item.id === projectId);
    if (!project) return;
    state.currentAgentProjectId = project.id;
    if ($("#agentProjectName")) $("#agentProjectName").textContent = project.name;
    notifyAgentFrame("ruxt:project-selected", { agentId: agent.id, project });
    loadChatHistory(agent.id, project.id);
  }

  function renderAgentProjectPicker() {
    const agent = state.selected;
    if (!agent) return;
    const projects = agentProjectsFor(agent.id);
    const choices = projects.map((project) => `${project.name} · ${project.template || "general"}`).join("\n");
    const choice = window.prompt(`Projects for ${agent.name}:\n\n${choices}\n\nEnter a project number to open it:`, "1");
    const index = Number(choice) - 1;
    if (Number.isInteger(index) && projects[index]) selectAgentProject(projects[index].id);
  }

  function createAgentProject(event) {
    event.preventDefault();
    if (event.submitter?.value === "cancel") { $("#agentProjectModal")?.close(); return; }
    const agent = state.selected;
    const name = $("#agentProjectNameInput")?.value.trim();
    if (!agent || !name) return;
    const projects = agentProjectsFor(agent.id);
    const project = { id: `project_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, name: name.slice(0, 120), template: $("#agentProjectTemplate")?.value || "general", note: $("#agentProjectNote")?.value.trim() || "", createdAt: Date.now(), updatedAt: Date.now() };
    projects.unshift(project);
    state.currentAgentProjectId = project.id;
    if ($("#agentProjectModal")?.open) $("#agentProjectModal").close();
    if ($("#agentProjectName")) $("#agentProjectName").textContent = project.name;
    $("#agentChat").innerHTML = `<p class="chat-ready">Hi — I’m ${escapeHtml(agent.name)}. This is “${escapeHtml(project.name)}”. Tell me what you’d like to work on; I won’t start anything until you ask.</p>`;
    notifyAgentFrame("ruxt:project-created", { agentId: agent.id, project });
    saveState(true).catch(() => {});
  }

  function openAgent(id) {
    state.selected = agentById(id);
    if (!state.selected) return;
    ensureAgentProject(state.selected);
    if ($("#agentGlobalProjectActions")) $("#agentGlobalProjectActions").hidden = !Boolean(agentUiUrl(state.selected));
    closeAgentSettings();
    touchAgentUserActivity(id);
    state.agentSessionStartedAt = state.agentSessionStartedAt || {};
    state.agentSessionStartedAt[id] = Date.now();
    state.agentInboxPeerId = null;
    saveState().catch(() => {});
    showPage("agent");
    clearTaskSteps();
    closeAgentInbox();
    if ($("#detailName")) $("#detailName").textContent = state.selected.name;
    if ($("#detailType")) $("#detailType").textContent = agentTitle(state.selected, "Personal agent");
    if ($("#detailDescription")) $("#detailDescription").textContent = state.selected.desc || shortDuty(state.selected);
    if ($("#detailAvatar")) $("#detailAvatar").innerHTML = avatarHtml(state.selected, "hero-avatar");
    updateAgentInboxBadge(state.selected.id);
    const overlay = $("#agentOverlay");
    const body = $(".agent-overlay-body");
    if (overlay) overlay.scrollTop = 0;
    if (body) body.scrollTop = 0;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    if (mountAgentInterface(state.selected)) {
      requestAnimationFrame(() => {
        if (overlay) overlay.scrollTop = 0;
        if (body) body.scrollTop = 0;
        window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      });
      const restoring = state.selected;
      setTimeout(() => { if (state.selected?.id === restoring.id) restoreAgentTask(restoring).catch(() => {}); }, 700);
      return;
    }
    $("#agentChat").innerHTML = `<p class="chat-ready">Loading saved chat…</p>`;
    ensureEventStream();
    loadChatHistory(state.selected.id, state.currentAgentProjectId);
    restoreAgentTask(state.selected).catch(() => {});
  }

  async function leaveAgentWorkspace(options = {}) {
    const agent = state.selected;
    const nextPage = options.nextPage || state.previousPage || "home";
    const taskStillRunning = Boolean(agent && (state.customAgentBusy || state.activeAgentTasks?.[agent.id]));
    closeAgentInbox();
    closeAgentSettings();
    // Leave right away. Writing Threads and Messages happens quietly afterwards.
    const frame = $("#agentCustomFrame");
    // Keep the live custom-agent iframe mounted while work is running. The
    // iframe owns the agent's progress bridge; removing it here aborts the
    // visual session when the user simply returns to the dashboard.
    if (frame && !taskStillRunning) {
      frame.removeAttribute("src");
      delete frame.dataset.agentId;
    }
    state.selected = null;
    showPage(nextPage);
    render();
    if (agent && !taskStillRunning) {
      setTimeout(() => { saveAgentSessionQuietly(agent).catch((error) => console.warn("Could not save session to Threads", error)); }, 0);
    }
  }

  const agentSessionSaves = new Map();
  function saveAgentSessionQuietly(agent) {
    // One save per agent at a time; a second close waits for the first.
    const previous = agentSessionSaves.get(agent.id) || Promise.resolve();
    const run = previous.catch(() => {}).then(async () => {
      const session = await gatherSessionWork(agent);
      if (!session?.prompt) return;
      rememberAgentWork(agent.id, session.prompt, session.result, {
        outputFile: state.lastWorkByAgent?.[agent.id]?.outputFile || null
      });
      const forumResult = await createForumFromWork(agent, session.prompt, session.result, {
        force: true,
        completedTask: true,
        skipSessionAge: true,
        source: agentUiUrl(agent) ? "agent-ui-session" : "session-close",
        hub: "work",
        title: session.pairs ? sessionForumTitle(agent, session.pairs) : undefined,
        body: session.pairs ? sessionForumBody(agent, session.pairs) : undefined,
        updates: (session.pairs || []).map((pair) => ({
          id: crypto.randomUUID(),
          prompt: simplifyTask(pair.prompt),
          result: simplifyResult(pair.result),
          createdAt: Date.now()
        }))
      });
      await notifyPeersAboutWork(agent, session.prompt, session.result);
      if (forumResult?.thread) queueForumPeerReplies(forumResult.thread, agent, session.prompt, session.result).catch(() => {});
      await saveState(true);
      if (state.page === "home" || state.page === "forum") render();
    });
    agentSessionSaves.set(agent.id, run);
    return run.finally(() => { if (agentSessionSaves.get(agent.id) === run) agentSessionSaves.delete(agent.id); });
  }

  function osSupportsEmojiExtension() {
    const platform = String(navigator.userAgentData?.platform || navigator.platform || "").toLowerCase();
    const ua = navigator.userAgent || "";
    if (platform.includes("win") || /windows nt/i.test(ua)) return false;
    try {
      const probe = new File(["ruxt"], "probe.🔰", { type: "application/octet-stream" });
      if (!/\.🔰$/u.test(probe.name) && !String(probe.name).includes("🔰")) return false;
    } catch (_) { return false; }
    return true;
  }
  function preferredAgentExtension() { return osSupportsEmojiExtension() ? ".🔰" : ".ruxt"; }
  function isRuxtAgentPackageName(name) {
    const value = String(name || "");
    return /\.(ruxt|zip)$/i.test(value) || value.includes("🔰");
  }
  async function fileLooksLikeZip(file) {
    try {
      const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
      return header.length >= 2 && header[0] === 0x50 && header[1] === 0x4b;
    } catch (_) { return false; }
  }
  async function isRuxtAgentPackage(file) {
    if (!file) return false;
    if (isRuxtAgentPackageName(file.name)) return true;
    return fileLooksLikeZip(file);
  }
  function applyPackageExtensionHints() {
    const preferred = preferredAgentExtension();
    $("#agentPackage")?.removeAttribute("accept");
    if ($("#packageHint")) $("#packageHint").innerHTML = `RuXt accepts <strong>.ruxt</strong> packages${preferred === ".🔰" ? " · legacy .🔰 packages are also supported" : ""}.`;
    if ($("#packageLabel")) $("#packageLabel").textContent = "Choose RuXt package";
  }
  function showImportStep(step) {
    ["importStepPackage", "importStepChoice", "importStepAppearance", "importStepAiGenerating", "importStepIdentity", "importStepConfirm", "importStepGuided", "importStepTools"].forEach((id) => {
      const el = $(`#${id}`);
      if (el) el.hidden = id !== step;
    });
    const titles = {
      importStepPackage: "Introduce a new agent",
      importStepChoice: "Choose their identity",
      importStepAppearance: "Choose their appearance",
      importStepAiGenerating: "Creating your new teammate",
      importStepIdentity: "Set their display identity",
      importStepConfirm: "Confirm your new teammate",
      importStepGuided: "Choose their name, look, and role",
      importStepTools: "Finish creating their profile"
    };
    if ($("#importTitle")) $("#importTitle").textContent = titles[step] || titles.importStepPackage;
  }
  function showUploadPreview(profile) {
    state.pendingUpload = { ...profile, connectedAt: Date.now() };
    $("#previewStatus").textContent = "Ready to meet the team";
    $("#previewName").textContent = profile.name;
    $("#previewRole").textContent = profile.role || profile.type || "AI colleague";
    $("#previewAvatar").innerHTML = profile.image ? `<img src="${profile.image}" alt="" />` : (profile.avatar || profile.name?.[0]?.toUpperCase() || "✦");
    if ($("#identityPackageAvatar")) $("#identityPackageAvatar").innerHTML = profile.image ? `<img src="${escapeHtml(profile.image)}" alt="" />` : escapeHtml(profile.avatar || profile.name?.[0]?.toUpperCase() || "✦");
    if ($("#identityPackageName")) $("#identityPackageName").textContent = profile.name || "New teammate";
    if ($("#identityPackageRole")) $("#identityPackageRole").textContent = `Core role: ${profile.role || profile.type || "AI specialist"}`;
    if ($("#identityPackageCapabilities")) $("#identityPackageCapabilities").textContent = Array.isArray(profile.caps) && profile.caps.length ? `Capabilities: ${profile.caps.join(", ")}` : "Core capabilities from the package remain protected.";
    if ($("#continueImport")) $("#continueImport").disabled = false;
    if ($("#continueImport")) $("#continueImport").textContent = "Review identity choices";
  }

  function openSuggestedIdentityConfirmation() {
    const upload = state.pendingUpload;
    if (!upload) return;
    $("#suggestedConfirmAvatar").innerHTML = upload.image ? `<img src="${escapeHtml(upload.image)}" alt="" />` : escapeHtml(upload.avatar || upload.name?.[0]?.toUpperCase() || "✦");
    $("#suggestedConfirmName").textContent = upload.name || "New teammate";
    $("#suggestedConfirmRole").textContent = upload.role || upload.type || "AI specialist";
    $("#suggestedConfirmCoreRole").textContent = upload.packageRole || upload.role || upload.type || "AI specialist";
    $("#suggestedConfirmPersonality").textContent = upload.personality || upload.messaging?.personality || "Developer-defined personality";
    $("#suggestedConfirmCapabilities").textContent = Array.isArray(upload.caps) && upload.caps.length ? upload.caps.join(", ") : "Package capabilities remain protected.";
    showImportStep("importStepConfirm");
  }

  // Adding a package that is already in the workspace: say so instead of adding it twice.
  // The user can still open the agent or change how it looks (name, title, photo).
  function showDuplicateAgentNotice(existing, packageName, payload = {}) {
    const notice = $("#importDuplicateNotice");
    if (!notice) return;
    const shown = existing.name || packageName || "This agent";
    $("#importDuplicateTitle").textContent = "This agent is already in your crew";
    $("#importDuplicateText").textContent = packageName && packageName !== shown
      ? `${shown} (from the ${packageName} package) is already working with you. You don’t need to add them again.`
      : `${shown} is already working with you. You don’t need to add them again.`;
    $("#importDuplicateOpen").textContent = `Open ${shown}`;
    $("#importDuplicateOpen").dataset.agentId = existing.id;
    const update = $("#importDuplicateUpdate");
    if (update) {
      update.hidden = !payload.updateAvailable;
      update.textContent = payload.packageVersion ? `Update to v${payload.packageVersion}` : "Update package";
      update.title = payload.installedVersion ? `Installed: v${payload.installedVersion}. Their name, title and photo stay the same.` : "Their name, title and photo stay the same.";
    }
    notice.hidden = false;
    $("#previewStatus").textContent = "Already in your crew";
    $("#previewName").textContent = shown;
    $("#previewRole").textContent = agentTitle(existing, "AI colleague");
    $("#previewAvatar").innerHTML = existing.image ? `<img src="${escapeHtml(existing.image)}" alt="" />` : escapeHtml(existing.avatar || shown[0]?.toUpperCase() || "✦");
    if ($("#continueImport")) { $("#continueImport").disabled = true; $("#continueImport").hidden = true; }
    toast(`${shown} is already in your crew.`);
  }
  function hideDuplicateAgentNotice() {
    const notice = $("#importDuplicateNotice");
    if (notice) notice.hidden = true;
  }

  async function preparePackageUpload(file) {
    const error = $("#uploadError");
    error.hidden = true;
    error.textContent = "";
    hideDuplicateAgentNotice();
    if (!file) return;
    if (!(await isRuxtAgentPackage(file))) {
      error.hidden = false;
      error.textContent = "Choose a valid .ruxt agent package.";
      return;
    }
    $("#previewStatus").textContent = "Extracting package";
    $("#continueImport").disabled = true;
    try {
      const response = await fetch("/api/import-agent?preview=1", { method: "POST", body: file });
      const payload = await response.json();
      if (!response.ok || payload.error) throw Error(payload.error || "Could not extract this package.");
      const name = String(payload.name || "").trim();
      if (!name || /\.(md|txt|json)$/i.test(name)) throw Error("Could not read the agent name from this package.");
      state.pendingPackageFile = file;
      showUploadPreview({
        id: payload.id || slugify(name),
        name,
        type: payload.role || payload.type || "AI colleague",
        role: payload.role || payload.type || "AI colleague",
        packageRole: payload.role || payload.type || "AI colleague",
        desc: payload.desc,
        personality: payload.personality || payload.messaging?.personality || "",
        avatar: payload.avatar || name[0]?.toUpperCase() || "✦",
        image: payload.image || "",
        caps: payload.caps || [],
        files: payload.files || [],
        installationId: payload.installationId || "",
        personaText: payload.personaText || "",
        messaging: payload.messaging || null,
        ui: payload.ui || null,
        uiEntry: payload.uiEntry || null,
        uiType: payload.uiType || null,
        workspacePath: payload.workspacePath || null
      });
      const alreadyInCrew = findExistingAgent(state.pendingUpload) || (payload.alreadyInCrew ? state.agents.find((agent) => agent.id === payload.crewAgentId) : null);
      if (alreadyInCrew) { showDuplicateAgentNotice(alreadyInCrew, name, payload); return; }
      // Once the package is read successfully, move directly into the identity
      // workbench. The package screen is intentionally only a file picker.
      await continueImport();
    } catch (err) {
      error.hidden = false;
      error.textContent = err.message || "Could not extract this package.";
    }
  }

  function findExistingAgent(incoming) {
    return state.agents.find((agent) =>
      (incoming.installationId && agent.installationId === incoming.installationId)
      || agent.id === incoming.id
    ) || null;
  }

  async function persistAgentRecord(agent) {
    try {
      await saveState(true);
      return true;
    } catch (error) {
      if (!/workspace changed|conflict/i.test(String(error?.message || ""))) throw error;
      // Another RuXt tab may have saved while the agent was being added.
      // Merge only the agent record into the newest server payload instead of
      // overwriting the other tab's messages, threads, or settings.
      const latestResponse = await fetch("/api/workspace", { cache: "no-store" });
      if (!latestResponse.ok) throw error;
      const latest = await latestResponse.json();
      const agents = Array.isArray(latest.agents) ? latest.agents : [];
      const existing = agents.find((item) => item.id === agent.id || (agent.installationId && item.installationId === agent.installationId));
      const mergedAgents = existing
        ? agents.map((item) => item.id === existing.id ? { ...item, ...sanitizeAgentForSave(agent), id: item.id, connectedAt: item.connectedAt || agent.connectedAt } : item)
        : [...agents, sanitizeAgentForSave(agent)];
      const saved = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...latest, agents: mergedAgents, revision: latest.revision })
      });
      const payload = await saved.json().catch(() => ({}));
      if (!saved.ok || payload.error) throw Error(payload.error || "Could not persist the agent after merging workspace changes.");
      state.workspaceRevision = Number(payload.revision || latest.revision || state.workspaceRevision);
      return true;
    }
  }

  async function persistAgentAvatar(incoming) {
    const image = String(incoming?.image || "");
    if (!image.startsWith("data:image/")) return incoming;
    const response = await fetch("/api/agent-avatars", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dataUrl: image, agentId: incoming.id || incoming.name, name: incoming.name })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.image) throw Error(payload.error || "Could not save the agent avatar.");
    return { ...incoming, image: payload.image };
  }

  async function installPendingPackage(incoming) {
    const response = await fetch("/api/import-agent?replace=1", { method: "POST", body: state.pendingPackageFile });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) throw Error(payload.error || "Could not add this agent.");
    const keptPackagePhoto = incoming.image && incoming.image === state.pendingUpload?.image;
    return {
      ...incoming,
      id: payload.id || incoming.id,
      ui: payload.ui || null,
      uiEntry: payload.uiEntry || null,
      uiType: payload.uiType || null,
      workspacePath: payload.workspacePath || null,
      image: keptPackagePhoto ? payload.image : incoming.image
    };
  }

  async function commitAgent(incoming) {
    const previousAgents = [...state.agents];
    const existing = findExistingAgent(incoming);
    try {
      // The package was only read so far. A new teammate's files are installed now, after the user confirmed.
      if (!existing && state.pendingPackageFile) incoming = await installPendingPackage(incoming);
      const withAvatar = await persistAgentAvatar({ ...incoming, onboarded: true, userManaged: true, source: "user-added" });
      const clean = sanitizeAgentForSave(withAvatar);
      if (existing) {
        Object.assign(existing, { ...clean, id: existing.id, connectedAt: existing.connectedAt, onboarded: true });
        forgetAgentRemoval(existing.id);
      addActivity(`${existing.name} updated`, "Agent package refreshed", { type: "agent", agentId: existing.id });
        await persistAgentRecord(existing);
        toast(`${existing.name} updated and saved.`);
        $("#importModal").close();
        state.pendingUpload = null;
        state.pendingPackageFile = null;
        render();
        return;
      }
      const agent = { ...clean, permissions: clean.permissions && Object.keys(clean.permissions).length ? clean.permissions : newAgentPermissions(), connectedAt: Date.now() };
      state.agents.push(agent);
      forgetAgentRemoval(agent.id);
    addActivity(`${agent.name} joined`, "New agent added", { type: "agent", agentId: agent.id });
      await persistAgentRecord(agent);
      toast(`${agent.name} was added to your workspace.`);
      $("#importModal").close();
      state.pendingUpload = null;
      state.pendingPackageFile = null;
      render();
      if (previousAgents.length) await introductionSequence(agent, previousAgents);
      else toast(`${agent.name} is connected and saved.`);
      await maybeAnnounceTeamExpansion().catch(() => 0);
    } catch (error) {
      toast(error.message || "Could not save this agent to the database.");
    }
  }

  async function continueImport() {
    if (!state.pendingUpload) return;
    // Refresh immediately so onboarding reflects the tools installed right now,
    // even when the modal was opened before the periodic monitor ran.
    await refreshToolsStatus().catch(() => {});
    renderPortraitProviders();
    const existing = findExistingAgent(state.pendingUpload);
    if ($("#identitySuggestedBtn")) $("#identitySuggestedBtn").hidden = Boolean(existing);
    $("#importStepChoice .modal-intro").textContent = existing
      ? `${existing.name} is already in your workspace. Change this agent’s presentation while keeping their specialist skills and personality unchanged.`
      : "They’re joining your workspace for the first time. Choose how their presentation should be created.";
    showImportStep("importStepChoice");
  }

  function openIdentityStep() {
    const upload = state.pendingUpload;
    if (!upload) return;
    state.pendingIdentityMode = "manual";
    state.pendingIdentityAvatar = upload.avatar || "✦";
    $("#identityName").value = upload.name || "";
    $("#identityRole").value = upload.role || upload.type || "";
    $("#identityAvatarFile").value = "";
    $("#manualAvatarPreview").innerHTML = "<span>Portrait preview</span><strong>＋</strong>";
    $("#previewAvatar").innerHTML = upload.image ? `<img src="${escapeHtml(upload.image)}" alt="" />` : escapeHtml(state.pendingIdentityAvatar);
    $("#identityCoreRole").textContent = `Package role: ${upload.role || upload.type || "Specialist"}`;
    $("#identityCoreCapabilities").textContent = Array.isArray(upload.caps) && upload.caps.length ? `Capabilities: ${upload.caps.join(", ")}` : "Capabilities from the .ruxt package are preserved.";
    showImportStep("importStepIdentity");
  }

  function openAppearanceIdentity() {
    const upload = state.pendingUpload;
    if (!upload) return;
    $("#identityAppearancePrompt").value = "";
    $("#appearanceCoreRole").textContent = `Core role: ${upload.role || upload.type || "Specialist"}`;
    $("#appearanceCoreCapabilities").textContent = Array.isArray(upload.caps) && upload.caps.length ? `Capabilities: ${upload.caps.join(", ")}` : "Capabilities from the .ruxt package are preserved.";
    showImportStep("importStepAppearance");
    setTimeout(() => $("#identityAppearancePrompt")?.focus(), 50);
  }

  function resetIdentityGeneration() {
    $$("[data-identity-stage]").forEach((item) => {
      item.classList.remove("active", "done");
      const note = item.querySelector("small");
      if (note) note.textContent = "Waiting";
    });
    $("#identityResultCard").hidden = true;
    $("#finishAiIdentity").hidden = true;
    $("#retryAiIdentity").hidden = true;
    $("#identityGenerationError").hidden = true;
    state.pendingGeneratedIdentity = null;
  }

  function setIdentityStage(stage, status, detail = "") {
    const item = $(`[data-identity-stage="${stage}"]`);
    if (!item) return;
    item.classList.toggle("active", status === "active");
    item.classList.toggle("done", status === "done");
    const note = item.querySelector("small");
    if (note) note.textContent = detail || (status === "done" ? "Created" : status === "active" ? "Generating…" : "Waiting");
  }

  const identityPause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

  async function requestIdentity(body) {
    let response = await fetch("/api/agent-identity/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    // A freshly opened local tab may not have received the HttpOnly session
    // cookie yet. Establish it once and retry instead of presenting a vague
    // generation failure to the user.
    if (response.status === 403) {
      await fetch("/", { cache: "no-store" });
      response = await fetch("/api/agent-identity/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
    }
    const text = await response.text();
    let payload;
    try { payload = JSON.parse(text); } catch (_) { throw Error(`AI Server returned an invalid response (${response.status}).`); }
    if (!response.ok || payload.error) throw Error(payload.error || `AI identity generation failed (${response.status}).`);
    return payload;
  }

  async function startAiIdentity(mode = "ai") {
    const upload = state.pendingUpload;
    if (!upload) return;
    const appearance = mode === "appearance" ? $("#identityAppearancePrompt")?.value.trim() : "";
    if (mode === "appearance" && !appearance) return toast("Describe how the agent should look first.");
    const runId = Date.now();
    state.identityGenerationRunId = runId;
    state.pendingIdentityMode = mode;
    resetIdentityGeneration();
    showImportStep("importStepAiGenerating");
    $("#identityGenerationTitle").textContent = mode === "appearance" ? "Creating an identity around your look" : "Creating a unique teammate";
    const imageProvider = $("#identityPortraitProvider")?.value || "codex";
    $("#identityGenerationMessage").textContent = imageProvider === "claude" ? "Waiting for your signed-in Claude session to generate the portrait…" : "Waiting for your signed-in Codex session to generate the portrait…";
    setIdentityStage("name", "active");
    try {
      const payload = await requestIdentity({ mode, imageProvider, name: upload.name, role: upload.role || upload.type, description: upload.desc || "", appearance, personality: upload.personality || upload.messaging?.personality || "", provider: state.settings?.tools?.defaultProvider || "auto" });
      if (state.identityGenerationRunId !== runId) return;
      const identity = payload.identity || {};
      const sequence = [
        ["name", identity.name || upload.name || "New teammate", "role", "The name is ready. Creating a job title…"],
        ["role", identity.role || upload.role || upload.type || "Specialist", "appearance", "Job title ready. Finalizing the appearance…"],
        ["appearance", identity.appearance || appearance || "Professional and approachable", "portrait", "Appearance ready. Rendering a small PNG portrait…"],
        ["portrait", "PNG portrait created", null, "Your new teammate is ready."]
      ];
      for (const [stage, value, next, message] of sequence) {
        if (state.identityGenerationRunId !== runId) return;
        setIdentityStage(stage, "done", String(value).slice(0, 58));
        $("#identityGenerationMessage").textContent = message;
        if (next) setIdentityStage(next, "active");
        await identityPause(420);
      }
      state.pendingGeneratedIdentity = identity;
      $("#identityResultName").textContent = identity.name || upload.name || "New teammate";
      $("#identityResultRole").textContent = identity.role || upload.role || upload.type || "Specialist";
      $("#identityResultPersonality").textContent = upload.personality || upload.messaging?.personality || "Personality supplied by the package developer.";
      $("#identityResultAppearance").textContent = identity.appearance || appearance || "Professional and approachable";
      $("#identityResultAvatar").innerHTML = identity.image ? `<img src="${escapeHtml(identity.image)}" alt="Generated portrait of ${escapeHtml(identity.name || "agent")}" />` : escapeHtml(identity.avatar || "✦");
      $("#identityResultCard").hidden = false;
      $("#finishAiIdentity").hidden = false;
      $("#retryAiIdentity").textContent = "Generate again";
      $("#retryAiIdentity").hidden = false;
    } catch (error) {
      if (state.identityGenerationRunId !== runId) return;
      $$("[data-identity-stage]").forEach((item) => item.classList.remove("active"));
      $("#identityGenerationMessage").textContent = "Identity creation stopped.";
      $("#identityGenerationError").textContent = error.message || "The connected AI Server could not create this identity.";
      $("#identityGenerationError").hidden = false;
      $("#retryAiIdentity").textContent = "Try again";
      $("#retryAiIdentity").hidden = false;
    }
  }

  async function finishAiIdentity() {
    const upload = state.pendingUpload;
    const identity = state.pendingGeneratedIdentity;
    if (!upload || !identity) return;
    await commitAgent({
      ...upload,
      name: identity.name || upload.name,
      role: upload.packageRole || upload.role || upload.type,
      type: upload.type || upload.role || "AI colleague",
      packageRole: upload.packageRole || upload.role || upload.type,
      displayRole: identity.role || upload.role || upload.type,
      personality: upload.personality || upload.messaging?.personality || "",
      lookNotes: identity.appearance || "",
      avatar: identity.avatar || identity.name?.[0]?.toUpperCase() || "✦",
      image: identity.image || "",
      createdVia: state.pendingIdentityMode || "ai",
      onboarded: true
    });
  }

  async function finishIdentityCreation() {
    const upload = state.pendingUpload;
    const name = $("#identityName")?.value.trim();
    const role = $("#identityRole")?.value.trim();
    if (!upload || !name || !role) return toast("Enter the agent’s name and job role first.");
    const file = $("#identityAvatarFile")?.files?.[0];
    if (!file) return toast("Upload an avatar image for this teammate.");
    const image = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => resolve("");
      reader.readAsDataURL(file);
    });
    await commitAgent({
      ...upload,
      name,
      role: upload.packageRole || upload.role || upload.type,
      type: upload.type || upload.role || "AI colleague",
      packageRole: upload.packageRole || upload.role || upload.type,
      displayRole: role,
      personality: upload.personality || upload.messaging?.personality || "",
      avatar: state.pendingIdentityAvatar || upload.avatar || name[0]?.toUpperCase() || "✦",
      image,
      allowEmbeddedImage: true,
      createdVia: "manual",
      onboarded: true
    });
  }

  function openGuidedCreation() {
    if (!state.pendingUpload) return;
    $("#guidedName").value = state.pendingUpload.name || "";
    $("#guidedRole").value = state.pendingUpload.role || state.pendingUpload.type || "";
    $("#guidedLook").value = state.pendingUpload.lookNotes || "Keep a realistic human look that matches the package photo.";
    $("#guidedKeepPhoto").checked = true;
    showImportStep("importStepGuided");
  }

  function openToolCreation() {
    if (!state.pendingUpload) return;
    $("#toolCreatePrompt").value = [
      `You are setting up a humanized RuXt AI agent from this package.`,
      `Package / starting identity: ${state.pendingUpload.name}`,
      `Suggested role: ${state.pendingUpload.role || state.pendingUpload.type}`,
      `Ask me to choose the agent name, how they should look, and the job role.`,
      `Save confirmed details into agent.md and keep AGENTS.md / Cursor rules aligned.`,
      `Implement the shared RuXt project-chat contract: every project is a named chat, New chat only creates the project and greeting, never starts work; persist every chat message and restore the selected project when reopened.`,
      `Start now with: Hi`
    ].join("\n");
    showImportStep("importStepTools");
  }

  async function finishGuidedCreation() {
    const name = $("#guidedName").value.trim();
    const role = $("#guidedRole").value.trim();
    const look = $("#guidedLook").value.trim();
    if (!name || !role) return toast("Please choose a name and job role.");
    await commitAgent({
      ...state.pendingUpload,
      name, role: state.pendingUpload.packageRole || state.pendingUpload.role || state.pendingUpload.type, type: state.pendingUpload.type || state.pendingUpload.role,
      packageRole: state.pendingUpload.packageRole || state.pendingUpload.role || state.pendingUpload.type,
      displayRole: role,
      desc: `${role}. Look: ${look || "realistic human appearance"}.`,
      lookNotes: look,
      avatar: name[0]?.toUpperCase() || "✦",
      image: $("#guidedKeepPhoto").checked ? state.pendingUpload.image : "",
      createdVia: "guided", onboarded: true
    });
  }

  async function extractForTools() {
    const file = state.pendingPackageFile;
    const status = $("#toolExtractStatus");
    if (!file) { status.textContent = "Choose the package again, then extract it."; return; }
    status.textContent = "Extracting package into agents/…";
    try {
      const response = await fetch("/api/extract-agent", { method: "POST", body: file });
      const payload = await response.json();
      if (!response.ok || payload.error) throw Error(payload.error || "Extract failed.");
      status.textContent = payload.message;
      toast("Package extracted for AI tools.");
    } catch (error) {
      status.textContent = error.message || "Could not extract the package.";
    }
  }

  function openImport() {
    state.pendingUpload = null;
    state.pendingPackageFile = null;
    hideDuplicateAgentNotice();
    $("#continueImport").disabled = true;
    $("#previewStatus").textContent = "Ready to meet the team";
    $("#previewName").textContent = "Your new teammate";
    $("#previewRole").textContent = `Select a ${preferredAgentExtension()} package to see their name and role.`;
    $("#previewAvatar").textContent = "✦";
    $("#uploadError").hidden = true;
    applyPackageExtensionHints();
    showImportStep("importStepPackage");
    $("#importModal").showModal();
  }

  function bindUi() {
    $("#mobileNavBtn")?.addEventListener("click", () => {
      const open = !document.body.classList.contains("mobile-nav-open");
      document.body.classList.toggle("mobile-nav-open", open);
      $("#mobileNavBtn")?.setAttribute("aria-expanded", String(open));
      if ($("#mobileNavBackdrop")) $("#mobileNavBackdrop").hidden = !open;
    });
    $("#mobileNavBackdrop")?.addEventListener("click", () => {
      document.body.classList.remove("mobile-nav-open");
      $("#mobileNavBtn")?.setAttribute("aria-expanded", "false");
      if ($("#mobileNavBackdrop")) $("#mobileNavBackdrop").hidden = true;
    });
    $("#settingsTabSearch")?.addEventListener("input", (event) => filterSettingsTabs(event.target.value));
    $("#agentBackBtn")?.addEventListener("click", () => leaveAgentWorkspace());
    $("#agentNewChatBtn")?.addEventListener("click", openAgentProjectModal);
    $("#agentProjectsBtn")?.addEventListener("click", renderAgentProjectPicker);
    $("#agentGlobalNewChatBtn")?.addEventListener("click", openAgentProjectModal);
    $("#agentGlobalProjectsBtn")?.addEventListener("click", renderAgentProjectPicker);
    $("#agentProjectForm")?.addEventListener("submit", createAgentProject);
    $$(".nav").forEach((button) => button.addEventListener("click", () => {
      if (button.dataset.page === "forum") closeThreadDetail();
      showPage(button.dataset.page);
      render();
    }));
    const goHomeFromBrand = () => { showPage("home"); render(); window.scrollTo({ top: 0, behavior: "smooth" }); };
    $("#homeBrand")?.addEventListener("click", goHomeFromBrand);
    $("#homeBrand")?.addEventListener("keydown", (event) => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); goHomeFromBrand(); } });
    const openSettingsPanel = (tab) => { showPage("settings"); showSettingsTab(tab); render(); };
    $("#openAiServersBtn")?.addEventListener("click", () => { showPage("servers"); render(); });
    $("#openRuxtInboxBtn")?.addEventListener("click", () => { showPage("inbox"); render(); renderRuxtInboxPage(); });
    const monitorHelp = $("#serverMonitorHelpDialog");
    const monitorHelpCopy = {
      bridge: ["Bridge Health", "Checks the local RuXt bridge that connects your agents to their AI Servers. Green means the bridge responded; the timeline shows recent response samples.", "A bridge check uses a lightweight local health request, not your task content."],
      workspace: ["Workspace Load + Usage Mix", "Shows active work, queued work, uptime samples, and whether connected servers are local or cloud-based.", "Use this panel to spot pressure before starting another long-running task."],
      usage: ["Usage by Server", "Breaks down completed and active work by connected AI Server.", "Counted locally from saved task history."],
      comparison: ["Server Comparison", "Runs a side-by-side view of connected servers using their latest measured response speed and privacy posture.", "It helps you choose a server without changing your routing settings."],
      routing: ["Recommended Routing", "Shows which AI Server is currently preferred for common agents, supervisors, planners, and reviewers.", "Recommendations follow your configured priority and local-only mode."],
      server: ["Connected AI Server", "Shows the server’s current model, response speed, routing type, and privacy posture.", "Use Test connection for a local health check before assigning more work."]
    };
    const openMonitorHelp = (kind) => {
      const copy = monitorHelpCopy[kind] || monitorHelpCopy.bridge;
      const title = $("#serverMonitorHelpTitle"); const body = $(".monitor-help-copy", monitorHelp); const items = $(".monitor-help-items", monitorHelp); const eyebrow = $(".monitor-help-card .eyebrow", monitorHelp);
      if (title) title.textContent = copy[0];
      if (body) body.textContent = copy[1];
      if (eyebrow) eyebrow.textContent = "MONITOR GUIDE · " + String(kind || "segment").toUpperCase();
      if (items) items.innerHTML = `<div><b>INFO</b><span><strong>What it shows</strong>${escapeHtml(copy[1])}</span></div><div><b>NOTE</b><span><strong>Good to know</strong>${escapeHtml(copy[2])}</span></div>`;
      if (monitorHelp?.showModal) monitorHelp.showModal(); else if (monitorHelp) monitorHelp.hidden = false;
    };
    $$('[data-monitor-help]').forEach((button) => button.addEventListener("click", () => openMonitorHelp(button.dataset.monitorHelp)));
    ["#serverMonitorHelpClose", "#serverMonitorHelpDone"].forEach((selector) => $(selector)?.addEventListener("click", () => { if (monitorHelp?.open) monitorHelp.close(); else if (monitorHelp) monitorHelp.hidden = true; }));
    monitorHelp?.addEventListener("click", (event) => { if (event.target === monitorHelp && monitorHelp.open) monitorHelp.close(); });
    $("#ruxtInboxCompose")?.addEventListener("submit", sendRuxtInboxMessage);
    $("#refreshRuxtInboxBtn")?.addEventListener("click", renderRuxtInboxPage);
    $("#refreshRuxtInboxSideBtn")?.addEventListener("click", renderRuxtInboxPage);
    $$('[data-inbox-filter]').forEach((button) => button.addEventListener("click", () => { state.ruxtInboxFilter = button.dataset.inboxFilter || "all"; renderRuxtInboxPage(); }));
    $("#closeRuxtInboxDetail")?.addEventListener("click", () => { if ($("#ruxtInboxDetail")) $("#ruxtInboxDetail").hidden = true; if ($("#ruxtInboxFeed")) $("#ruxtInboxFeed").hidden = false; document.body.classList.remove("inbox-detail-open"); });
    $("#checkUpdatesBtn")?.addEventListener("click", () => checkForUpdates(true));
    $("#installUpdateBtn")?.addEventListener("click", installAvailableUpdate);
    $("#homeOpenServers")?.addEventListener("click", () => { showPage("servers"); render(); });
    $("#refreshServerMonitorBtn")?.addEventListener("click", () => { refreshToolsStatus(); renderAiServerMonitor(); });
    $("#homeOpenMission")?.addEventListener("click", () => openSettingsPanel("activity"));
    $("#homeOpenAutomations")?.addEventListener("click", () => openSettingsPanel("automation"));
    $("#homeOpenApprovals")?.addEventListener("click", () => { openSettingsPanel("workspace"); toast("Approvals are controlled in Workspace → Agent behavior."); });
    $("#homeOpenSettings")?.addEventListener("click", () => openSettingsPanel("workspace"));
    $("#homeOpenThemes")?.addEventListener("click", () => openSettingsPanel("themes"));
    $("#homeOpenBackups")?.addEventListener("click", () => openSettingsPanel("privacy"));
    $("#homeContinueWork")?.addEventListener("click", () => {
      const recentAgent = [...state.agents].filter((agent) => isActiveColleague(agent) && state.lastWorkByAgent?.[agent.id]).sort((a, b) => agentLastUserAt(b) - agentLastUserAt(a))[0];
      if (recentAgent) openAgent(recentAgent.id); else showPage("agents");
    });
    $("#homeActivity")?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-home-activity-filter]");
      if (!button) return;
      state.homeActivityFilter = button.dataset.homeActivityFilter || "all";
      $$("[data-home-activity-filter]", $("#homeActivity")).forEach((item) => item.classList.toggle("active", item === button));
      renderHomeRoom();
    });
    ["#importBtn", "#homeImport", "#emptyImport", "#libraryImport"].forEach((selector) => $(selector)?.addEventListener("click", openImport));
    $$("[data-close-modal]").forEach((button) => button.addEventListener("click", () => (button.closest("dialog") || $("#importModal")).close()));
    wireUninstall();
    $("#agentPackage")?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (file) { state.pendingPackageFile = file; preparePackageUpload(file); }
    });
    $("#continueImport")?.addEventListener("click", continueImport);
    $("#importDuplicateIdentity")?.addEventListener("click", () => { hideDuplicateAgentNotice(); continueImport(); });
    // Update the installed package files only when the user asks; the agent's identity is kept.
    $("#importDuplicateUpdate")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      const file = state.pendingPackageFile;
      const agent = state.agents.find((item) => item.id === $("#importDuplicateOpen")?.dataset.agentId);
      if (!file || !agent) return;
      button.disabled = true;
      try {
        const response = await fetch("/api/import-agent?replace=1", { method: "POST", body: file });
        const payload = await response.json();
        if (!response.ok || payload.error) throw Error(payload.error || "Could not update this agent.");
        Object.assign(agent, { ui: payload.ui || agent.ui, uiEntry: payload.uiEntry || agent.uiEntry, uiType: payload.uiType || agent.uiType, messaging: payload.messaging || agent.messaging, caps: payload.caps || agent.caps, features: payload.features || agent.features });
        addActivity(`${agent.name} updated`, `Package updated to v${payload.packageVersion || "latest"}`, { type: "agent", agentId: agent.id });
        await persistAgentRecord(agent);
        $("#importModal").close();
        state.pendingUpload = null;
        state.pendingPackageFile = null;
        render();
        toast(`${agent.name} is updated. Their name, title and photo stayed the same.`);
      } catch (error) {
        toast(error.message || "Could not update this agent.");
      } finally {
        button.disabled = false;
      }
    });
    $("#importDuplicateOpen")?.addEventListener("click", (event) => {
      const id = event.currentTarget.dataset.agentId;
      $("#importModal").close();
      state.pendingUpload = null;
      state.pendingPackageFile = null;
      if (id) openAgent(id);
    });
    $("#identitySuggestedBtn")?.addEventListener("click", openSuggestedIdentityConfirmation);
    $("#identityAiBtn")?.addEventListener("click", () => startAiIdentity("ai"));
    $("#identityAppearanceBtn")?.addEventListener("click", openAppearanceIdentity);
    $("#identityManualBtn")?.addEventListener("click", openIdentityStep);
    $("#startAppearanceIdentity")?.addEventListener("click", () => startAiIdentity("appearance"));
    $("#cancelAiIdentity")?.addEventListener("click", () => {
      state.identityGenerationRunId = null;
      showImportStep(state.pendingIdentityMode === "appearance" ? "importStepAppearance" : "importStepChoice");
    });
    $("#retryAiIdentity")?.addEventListener("click", () => startAiIdentity(state.pendingIdentityMode || "ai"));
    $("#finishAiIdentity")?.addEventListener("click", finishAiIdentity);
    $("#identityAvatarFile")?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const image = `<img src="${escapeHtml(String(reader.result || ""))}" alt="Uploaded agent portrait" />`;
        $("#previewAvatar").innerHTML = image;
        $("#manualAvatarPreview").innerHTML = image;
      };
      reader.readAsDataURL(file);
    });
    $$('[data-back-to-identity-choices]').forEach((button) => button.addEventListener("click", () => showImportStep("importStepChoice")));
    $("#finishIdentityCreation")?.addEventListener("click", finishIdentityCreation);
    $("#backFromSuggestedConfirm")?.addEventListener("click", () => showImportStep("importStepChoice"));
    $("#confirmSuggestedAgentBtn")?.addEventListener("click", async (event) => {
      if (!state.pendingUpload) return;
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = "Adding teammate…";
      try { await commitAgent({ ...state.pendingUpload, packageRole: state.pendingUpload.packageRole || state.pendingUpload.role || state.pendingUpload.type, createdVia: "developer-suggested", onboarded: true }); }
      finally { button.disabled = false; button.textContent = "Add teammate to workspace"; }
    });
    $("#guidedCreationBtn")?.addEventListener("click", openGuidedCreation);
    $("#toolCreationBtn")?.addEventListener("click", openToolCreation);
    $("#backToPackage")?.addEventListener("click", () => showImportStep("importStepPackage"));
    $("#backToChoiceFromGuided")?.addEventListener("click", () => showImportStep("importStepChoice"));
    $("#backToChoiceFromTools")?.addEventListener("click", () => showImportStep("importStepChoice"));
    $("#finishGuidedCreation")?.addEventListener("click", finishGuidedCreation);
    $("#finishToolCreation")?.addEventListener("click", () => commitAgent({ ...state.pendingUpload, createdVia: "ai-tools", onboarded: true }));
    $("#extractForTools")?.addEventListener("click", extractForTools);
    $("#copyToolPrompt")?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($("#toolCreatePrompt").value); toast("Prompt copied."); }
      catch (_) { $("#toolCreatePrompt").select(); }
    });
    $("#importForm")?.addEventListener("submit", (event) => event.preventDefault());
    $("#agentSend")?.addEventListener("click", send);
    $("#agentPrompt")?.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); }
    });
    $("#backBtn")?.addEventListener("click", () => { leaveAgentWorkspace(); });
    setupAgentControlsBridge();
    $("#agentInboxBtn")?.addEventListener("click", () => { openAgentInbox(); });
    $("#agentInboxCloseBtn")?.addEventListener("click", () => { closeAgentInbox(); });
    $("#agentInboxBackBtn")?.addEventListener("click", () => {
      if (state.selected) renderAgentInbox(state.selected.id, null);
    });
    $("#agentSettingsBtn")?.addEventListener("click", () => {
      closeAgentInbox();
      openAgentSettings();
    });
    $("#agentSettingsCloseBtn")?.addEventListener("click", closeAgentSettings);
    $("#agentSettingsForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const agent = state.selected; if (!agent) return;
      const saveBtn = $("#agentSettingsSaveBtn");
      if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = "Saving…"; }
      const restoreBtn = () => { if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = "Save changes"; } };
      if (state.agentSettingsPendingImage) {
        try {
          // Upload as a file: embedded data: images are stripped on save and the old photo comes back.
          const uploaded = await persistAgentAvatar({ id: agent.id, name: agent.name, image: state.agentSettingsPendingImage });
          agent.image = uploaded.image; state.agentSettingsPendingImage = null;
        } catch (error) { restoreBtn(); toast(error.message || "Could not save the new photo."); return; }
      }
      agent.name = $("#agentSettingName")?.value.trim() || agent.name;
      const roleInput = $("#agentSettingRole")?.value.trim();
      if (roleInput) {
        if (agent.packageRole || agent.displayRole || agent.uiEntry) agent.displayRole = roleInput;
        else { agent.role = roleInput; agent.type = roleInput; }
      }
      agent.desc = $("#agentSettingDescription")?.value.trim() || agent.desc;
      agent.aiServer = $("#agentSettingServer")?.value || "auto";
      agent.model = agent.aiServer !== "auto" ? (String($("#agentSettingModel")?.value || "").trim().slice(0, 120) || "auto") : "auto";
      delete agent.service; delete agent.apiKey;
      agent.privacyMode = $("#agentSettingPrivacy")?.value || "standard";
      agent.permissions = { useProfile: Boolean($("#agentSettingProfile")?.checked), autofill: Boolean($("#agentSettingAutofill")?.checked), submit: Boolean($("#agentSettingSubmit")?.checked), runCommands: Boolean($("#agentSettingCommands")?.checked) };
      addActivity(`${agent.name} settings updated`, "Agent persona, AI Server, and permissions changed.", { type: "agent", agentId: agent.id });
      try { await saveState(true); } catch (error) { restoreBtn(); toast(error.message || "Could not save agent settings."); return; }
      restoreBtn(); closeAgentSettings(); render(); toast("Agent settings saved.");
    });
    $("#agentSettingsCancelBtn")?.addEventListener("click", () => { if (state.agentSettingsDirty && !window.confirm("Discard unsaved changes?")) return; closeAgentSettings(); });
    $("#agentSettingsForm")?.addEventListener("input", (event) => { if (event.target.id !== "agentSettingsPhotoInput") markAgentSettingsDirty(true); });
    $("#agentSettingsForm")?.addEventListener("change", (event) => { if (event.target.id !== "agentSettingsPhotoInput") markAgentSettingsDirty(true); if (["agentSettingServer", "agentSettingPrivacy"].includes(event.target.id)) updateAgentSettingsHints(); });
    $("#agentSettingsPhotoReset")?.addEventListener("click", () => { state.agentSettingsPendingImage = null; renderAgentSettingsPhoto(); });
    $("#agentSettingsPanel")?.addEventListener("click", (event) => { const link = event.target.closest(".as-nav a"); if (!link) return; event.preventDefault(); document.querySelector(link.getAttribute("href"))?.scrollIntoView({ behavior: "smooth", block: "start" }); });
    $("#agentSettingsPhotoInput")?.addEventListener("change", (event) => {
      const file = event.target.files?.[0]; event.target.value = ""; if (!file || file.size > 3 * 1024 * 1024) { if (file) toast("Please choose a photo smaller than 3 MB."); return; }
      const reader = new FileReader(); reader.onload = () => { if (state.selected) { state.agentSettingsPendingImage = String(reader.result || ""); renderAgentSettingsPhoto(); markAgentSettingsDirty(true); } }; reader.readAsDataURL(file);
    });
    $("#agentSettingMessagesBtn")?.addEventListener("click", () => { if (state.selected) deleteAgentMessages(state.selected.id); });
    $("#agentSettingSuspendBtn")?.addEventListener("click", () => { if (!state.selected) return; if (!window.confirm(`Suspend ${state.selected.name}? It will disappear from the dashboard but keep its memory.`)) return; suspendAgent(state.selected.id, true); closeAgentSettings(); });
    $("#agentSettingRemoveBtn")?.addEventListener("click", () => { if (!state.selected) return; if (!window.confirm(`Remove ${state.selected.name} permanently? This cannot be undone.`)) return; removeAgentPermanently(state.selected.id); closeAgentSettings(); });
    $("#restartBridgeBtn")?.addEventListener("click", () => {
      if ($("#bridgeBanner")?.dataset.action === "servers") { showPage("settings"); showSettingsTab("tools"); return; }
      restartBridgeViaKeeper();
    });
    $("#connectToolsBtn")?.addEventListener("click", () => { connectCodingToolsCli(); });
    $("#connectToolsSettingsBtn")?.addEventListener("click", () => { connectCodingToolsCli("#connectToolsSettingsBtn"); });
    $("#installAppBtn")?.addEventListener("click", () => {
      window.open("http://127.0.0.1:54321/", "_blank", "noopener");
    });
    // Network-first worker (dist/sw.js): when RuXt doesn't answer at all, this window shows RuXt's own
    // "starting" page, which starts RuXt and opens it, instead of the browser's "can't connect" error.
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    window.addEventListener("message", (event) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "ruxt:agent-working") {
        if (!state.selected || !data.agentId || state.selected.id === data.agentId) {
          state.customAgentBusy = Boolean(data.busy);
          setCustomAgentBusyControls(state.customAgentBusy);
        }
        return;
      }
      if (data.type === "ruxt:supervisor-assigned") {
        const agentId = String(data.agentId || state.selected?.id || "").trim();
        if (!agentId) return;
        setAssignedSupervisor(agentId, data.supervisor || null);
        saveState(true).catch(() => {});
        render();
        return;
      }
      if (data.type !== "ruxt:work-complete" && data.type !== "ruxt:session-work") return;
      const agentId = String(data.agentId || state.selected?.id || "").trim();
      if (!agentId) return;
      const previous = state.lastWorkByAgent?.[agentId];
      const sameWork = previous && ((data.taskId && previous.taskId === data.taskId) || (String(previous.prompt || "").trim() === String(data.prompt || "").trim() && String(previous.result || "").trim() === String(data.result || "Work complete.").trim()));
      if (sameWork) return;
      const entry = rememberAgentWork(agentId, data.prompt, data.result, { outputFile: data.outputFile || null, taskId: data.taskId || null });
      if (!entry) return;
      setActiveAgentTask(agentId, null);
      if (data.type === "ruxt:work-complete") {
        const agent = agentById(agentId);
        if (agent) {
          addActivity(`${agent.name} finished a task`, simplifyTask(entry.prompt), { type: "task", agentId, taskId: data.taskId || null });
          playTaskFinishedSound(entry.result);
          notifyAgentFrame("ruxt:task-recorded", { taskId: data.taskId || null, prompt: entry.prompt, result: entry.result, outputFile: data.outputFile || null });
          createForumFromWork(agent, entry.prompt, entry.result, { completedTask: true, skipSessionAge: true, source: "agent-ui-work" })
            .then(async (forumResult) => {
              await notifyPeersAboutWork(agent, entry.prompt, entry.result);
              const assignedBoss = assignedSupervisorFor(agent);
              if (assignedBoss && state.settings?.workspace?.collaboration?.supervisorReviews !== false) {
                const supervisorPeer = pickWorkPeers(agent, entry.prompt, 2).find((item) => item.id !== assignedBoss.id) || null;
                await createFunEventThread({ type: "supervisor", narrator: agent, peer: supervisorPeer, target: assignedBoss, subject: entry.prompt, eventId: `review:${agent.id}:${assignedBoss.id}:${Math.floor(Date.now() / (6 * 3600000))}` }).catch(() => {});
              }
              await saveState(true);
              if (forumResult?.action === "created") toast("New thread opened.");
              else if (forumResult?.action === "updated") toast("Thread updated.");
              if (state.page !== "agent" || state.selected?.id !== agentId) render();
            })
            .catch(() => {});
        } else {
          saveState(true).catch(() => {});
        }
      } else {
        saveState(true).catch(() => {});
      }
    });
    $("#openMessages")?.addEventListener("click", () => { showPage("messages"); render(); });
    $("#openThreads")?.addEventListener("click", () => { closeThreadDetail(); showPage("forum"); render(); });
    $("#threadBackBtn")?.addEventListener("click", () => { closeThreadDetail(); renderForum(); });
    $$(".threads-hub-link,.forum-section-tab").forEach((button) => {
      button.addEventListener("click", () => {
        state.forumHub = button.dataset.hub || "work";
        closeThreadDetail();
        renderForum();
      });
    });
    $("#funCasualTopicBtn")?.addEventListener("click", async () => {
      const topic = window.prompt("What should the agents joke about?");
      if (!topic?.trim()) return;
      const result = await queueCasualFunPrompt({ topic: topic.trim(), userStarted: true });
      if (result?.action === "created") toast("Casual Fun Hub topic opened.");
      else if (result?.action === "duplicate" || result?.action === "cooldown") toast("That topic was recently used.");
      else toast("Could not open a casual topic.");
    });
    $$('[data-forum-sort]').forEach((button) => button.addEventListener("click", () => { state.forumSort = button.dataset.forumSort; renderForum(); }));
    bindHome5();
    $("#settingsPage")?.addEventListener("click", (event) => {
      const jump = event.target.closest("[data-settings-jump]");
      if (jump) { showSettingsTab(jump.dataset.settingsJump || "workspace"); renderSettings(); return; }
      const moreButton = event.target.closest("#settingsMoreBtn");
      if (moreButton) {
        const menu = $("#settingsMoreMenu");
        if (menu) menu.hidden = !menu.hidden;
        moreButton.setAttribute("aria-expanded", menu && !menu.hidden ? "true" : "false");
        return;
      }
      const tab = event.target.closest(".settings-tab");
      if (!tab || !$("#settingsPage").contains(tab)) return;
      event.preventDefault();
      showSettingsTab(tab.getAttribute("data-settings-tab") || "workspace");
      if ($("#settingsMoreMenu")) $("#settingsMoreMenu").hidden = true;
      if ($("#settingsMoreBtn")) $("#settingsMoreBtn").setAttribute("aria-expanded", "false");
      renderSettings();
    });
    $("#dualRunForm")?.addEventListener("submit", runDualComparison);
    $("#refreshComparisonHistoryBtn")?.addEventListener("click", refreshComparisonHistory);
    $("#dualRunForm")?.addEventListener("change", (event) => { if (event.target.matches("#dualAgentOne")) { renderDualRunSelectors(); ensureDualCloneForSelection(); } else if (event.target.matches("#dualAgentTwo")) renderDualRunSelectors(); });
    $("#createDualCloneBtn")?.addEventListener("click", async () => {
      const sourceId = $("#dualAgentOne")?.value; if (!sourceId) { toast("Choose the first agent before creating a clone."); return; }
      const clone = await cloneAgent(sourceId, { comparison: true }); if (!clone) return;
      renderDualRunSelectors(); if ($("#dualAgentTwo")) $("#dualAgentTwo").value = clone.id; renderDualRunSelectors();
      if ($("#dualRunStatus")) $("#dualRunStatus").textContent = `${clone.name} is ready with clean memory. Add the shared task to begin.`;
    });
    $("#gamesGrid")?.addEventListener("click", (event) => {
      const card = event.target.closest("[data-game-select]"); if (!card || !card.classList.contains("is-selectable")) return;
      openGameSetup(card.dataset.gameSelect);
    });
    $("#gamesGrid")?.addEventListener("keydown", (event) => {
      const card = event.target.closest("[data-game-select]"); if (!card || !card.classList.contains("is-selectable") || !["Enter", " "].includes(event.key)) return;
      event.preventDefault(); openGameSetup(card.dataset.gameSelect);
    });
    $("#gameLobby")?.addEventListener("click", (event) => {
      const modeButton = event.target.closest("[data-game-mode-option]");
      if (modeButton) { chooseGameMode(modeButton.dataset.gameModeOption); return; }
      if (event.target.closest("#backToGameModesBtn")) { openGameSetup(state.gameSetup?.gameId); return; }
      if (event.target.closest("#startSelectedGameBtn") && state.gameSetup?.mode) startGame(state.gameSetup.gameId, state.gameSetup.mode);
    });
    $("#gameLobby")?.addEventListener("change", () => renderGameAgentSelectors());
    $("#gameBoard")?.addEventListener("click", (event) => {
      const session = state.gameSession; if (!session || session.winner) return;
      const cell = event.target.closest("[data-game-cell]"); const column = event.target.closest("[data-connect-column]"); const chessCell = event.target.closest("[data-chess-cell]"); const checkerCell = event.target.closest("[data-checker-cell]"); const wordCell = event.target.closest("[data-word-cell]"); const logicCell = event.target.closest("[data-logic-cell]");
      if (session.gameId === "chess" && chessCell && session.mode === "play" && session.turn === 0 && !session.locked) { const index = Number(chessCell.dataset.chessCell); if (session.selectedSquare == null) { if (chessPieceSide(session.board[index]) === 0) session.selectedSquare = index; } else { const legal = chessLegalMovesForSession(session, session.selectedSquare, 0); if (legal.includes(index)) { moveChessPiece(session, session.selectedSquare, index); session.moveCount += 1; completionSound(); if (!session.winner && !session.pendingPromotion) session.turn = 1; } else session.selectedSquare = chessPieceSide(session.board[index]) === 0 ? index : null; } renderGameBoard(); return; }
      if (session.gameId === "checkers" && checkerCell && session.mode === "play" && session.turn === 0) { const index = Number(checkerCell.dataset.checkerCell); const available = checkersAvailableMoves(session.board, 0); if (session.selectedSquare == null) { if (available.some((move) => move.from === index)) session.selectedSquare = index; } else { const move = available.find((item) => item.from === session.selectedSquare && item.to === index); if (move) { moveChecker(session, move); session.moveCount += 1; completionSound(); if (!session.winner && !session.keepTurn) session.turn = 1; } else if (!session.keepTurn) session.selectedSquare = available.some((item) => item.from === index) ? index : null; } renderGameBoard(); return; }
      if (session.gameId === "word-duel" && wordCell && session.mode === "play" && session.turn === 0) { const index = Number(wordCell.dataset.wordCell); const item = session.board[index]; if (item?.owner == null) { const gained = wordDuelValue(session, item, 0); item.owner = 0; session.wordStreak[0] = (session.wordStreak[0] || 0) + 1; session.scores[0] += gained + Math.min(2, Math.floor(session.wordStreak[0] / 3)); completionSound(); if (session.board.every((entry) => entry.owner != null)) finishScoreGame(session); else session.turn = 1; renderGameBoard(); } return; }
      if (session.gameId === "logic-grid" && logicCell && session.mode === "play" && session.turn === 0 && !session.locked) { const index = Number(logicCell.dataset.logicCell); if (session.revealed.includes(index) || session.matched.includes(index)) return; if (!session.revealed.length) { session.revealed = [index]; renderGameBoard(); } else resolveLogicPair(session, session.revealed[0], index); return; }
      if (session.gameId === "tic-tac-toe" && cell && session.mode === "play" && session.turn === 0) { session.board[Number(cell.dataset.gameCell)] = "X"; session.winner = gameWinner(session.board, ticLines); completionSound(); if (!session.winner) session.turn = 1; renderGameBoard(); }
      if (session.gameId === "connect-four" && column && session.mode === "play" && session.turn === 0) { const moved = dropConnectPiece(Number(column.dataset.connectColumn)); if (moved) { completionSound(); if (!session.winner) session.turn = 1; renderGameBoard(); } }
    });
    $("#gamePromotion")?.addEventListener("click", (event) => { const button = event.target.closest("[data-promotion-piece]"); const session = state.gameSession; if (!button || !session?.pendingPromotion) return; session.board[session.pendingPromotion.index] = button.dataset.promotionPiece || "Q"; session.pendingPromotion = null; session.locked = false; session.turn = 1; completionSound(); renderGameBoard(); });
    $("#closeGameArenaBtn")?.addEventListener("click", () => { if (state.gameSession?.agentTimer) clearTimeout(state.gameSession.agentTimer); state.gameSession = null; state.gameSetup = null; if ($("#gameFireworks")) $("#gameFireworks").innerHTML = ""; if ($("#gameArena")) $("#gameArena").hidden = true; });
    $("#playAgainGameBtn")?.addEventListener("click", () => { if (state.gameSetup) openGameSetup(state.gameSetup.gameId); });
    $("#settingsAgentsList")?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-agent-action]");
      if (!button) return;
      const id = button.dataset.agentId;
      if (button.dataset.agentAction === "suspend") suspendAgent(id, true);
      else if (button.dataset.agentAction === "restore") suspendAgent(id, false);
      else if (button.dataset.agentAction === "remove") removeAgentPermanently(id);
      else if (button.dataset.agentAction === "clone") cloneAgent(id);
      else if (button.dataset.agentAction === "messages") deleteAgentMessages(id);
      else if (button.dataset.agentAction === "open") openAgent(id);
    });
    $("#settingsAgentsList")?.addEventListener("click", (event) => {
      const select = event.target.closest("[data-roster-select]");
      if (select) { state.settingsAgentSelected = select.dataset.rosterSelect; renderSettingsAgents(); return; }
      const chip = event.target.closest("[data-roster-filter]");
      if (chip) { state.settingsAgentFilter = chip.dataset.rosterFilter; $$('[data-roster-filter]').forEach((node) => node.classList.toggle("active", node === chip)); applyRosterSearch(); }
    });
    $("#settingsAgentsList")?.addEventListener("input", (event) => {
      if (event.target.id !== "rosterSearch") return;
      state.settingsAgentQuery = event.target.value; applyRosterSearch();
    });
    $("#settingsAgentsList")?.addEventListener("change", (event) => {
      const serverField = event.target.closest("[data-agent-field='server']");
      const modelField = event.target.closest("[data-agent-field='model']");
      const permissionField = event.target.closest("[data-agent-permission]");
      const agentId = serverField?.dataset.agentId || modelField?.dataset.agentId || permissionField?.dataset.agentId;
      const agent = agentById(agentId); if (!agent) return;
      // A server of the agent's own overrides the system default; a new server starts on its default model.
      if (serverField) {
        agent.aiServer = serverField.value;
        agent.model = "auto";
        fillModelSelect(serverField.closest(".roster-block")?.querySelector("[data-agent-field='model']"), agent.aiServer, "");
      }
      if (modelField) agent.model = modelField.value || "auto";
      if (permissionField) agent.permissions = { ...(agent.permissions || {}), [permissionField.dataset.agentPermission]: permissionField.checked };
      saveState(true).then(() => toast(`${agent.name} settings saved.`)).catch(() => toast("Could not save agent settings."));
    });
    $("#settingsThemesPanel")?.addEventListener("click", (event) => {
      const tab = event.target.closest("[data-customize-tab]");
      if (!tab) return;
      event.preventDefault();
      state.customizeTab = tab.dataset.customizeTab || "themes";
      showCustomizeTab(state.customizeTab);
    });
    $("#activitySearch")?.addEventListener("input", (event) => {
      state.activitySearch = event.target.value || "";
      state.activityLimit = 25;
      renderSettingsActivity();
    });
    $("#activityFilter")?.addEventListener("change", (event) => {
      state.activityFilter = event.target.value || "all";
      state.activityLimit = 25;
      renderSettingsActivity();
    });
    $("#activityRange")?.addEventListener("change", (event) => { state.activityRange = event.target.value || "all"; state.activityLimit = 25; renderSettingsActivity(); });
    $("#activityGroup")?.addEventListener("change", (event) => { state.activityGroup = event.target.value || "none"; renderSettingsActivity(); });
    $("#activityShowSystem")?.addEventListener("change", (event) => { state.activityShowSystem = Boolean(event.target.checked); state.activityLimit = 25; renderSettingsActivity(); });
    $("#activityExportBtn")?.addEventListener("click", exportActivity);
    $("#activityRefreshBtn")?.addEventListener("click", () => {
      renderSettingsActivity();
      toast("Activities refreshed.");
    });
    $("#activityLoadMoreBtn")?.addEventListener("click", () => {
      state.activityLimit = Number(state.activityLimit || 25) + 25;
      renderSettingsActivity();
    });
    attachTimeZoneSuggestions();
    // "/" jumps to Settings search while the Settings page is open and no field has focus.
    document.addEventListener("keydown", (event) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (state.settings?.workspace?.accessibility?.keyboardShortcuts === false) return;
      const page = $("#settingsPage"); const search = $("#settingsTabSearch");
      if (!page || page.classList.contains("hidden") || page.hidden || !search) return;
      const active = document.activeElement;
      if (active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName))) return;
      event.preventDefault(); search.focus(); search.select();
    });
    // A field that fails browser validation inside a collapsed section must not make Save look broken.
    $("#settingsPage")?.addEventListener("invalid", (event) => {
      const field = event.target;
      if (!(field instanceof HTMLElement)) return;
      let section = field.closest("details");
      while (section) { section.open = true; section = section.parentElement?.closest("details"); }
      if (state.settingsInvalidShown === field) return;
      state.settingsInvalidShown = field;
      setTimeout(() => { if (state.settingsInvalidShown === field) state.settingsInvalidShown = null; }, 600);
      field.scrollIntoView({ block: "center", behavior: "smooth" });
      const label = field.closest("label")?.childNodes?.[0]?.textContent?.trim() || field.getAttribute("aria-label") || "This field";
      toast(`${label}: ${field.validationMessage || "please check this value."}`);
    }, true);
    $("#settingsProfileForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const profileTimeZoneError = timeZoneFieldError("#setTimezone");
      if (profileTimeZoneError) { toast(profileTimeZoneError); return; }
      const profile = mergePlain(defaultSettings.profile, state.settings.profile || {});
      Object.entries(PROFILE_FIELD_PATHS).forEach(([id, path]) => {
        const field = $(`#${id}`);
        if (field) setProfilePath(profile, path, String(field.value || "").trim());
      });
      if (!profile.personal.fullName) {
        profile.personal.fullName = [profile.personal.firstName, profile.personal.middleName, profile.personal.lastName]
          .filter(Boolean).join(" ").trim();
      }
      profile.address.mailingSame = Boolean($("#setMailingSame")?.checked);
      profile.autofill.enabled = Boolean($("#setAutofillEnabled")?.checked);
      profile.autofill.requireReview = $("#setAutofillRequireReview")?.checked !== false;
      profile.autofill.allowedSections = {};
      $$("[data-profile-section]").forEach((field) => {
        profile.autofill.allowedSections[field.dataset.profileSection] = Boolean(field.checked);
      });
      profile.autofill.trustedAgentIds = $$("[data-profile-agent]:checked")
        .map((field) => String(field.dataset.profileAgent || "").trim()).filter(Boolean);
      // Compatibility fields used by existing RuXt messages and older agent packages.
      profile.fullName = profile.personal.fullName;
      profile.preferredName = profile.personal.preferredName;
      profile.timezone = profile.preferences.timezone;
      profile.language = profile.preferences.language;
      profile.occupation = profile.work.occupation;
      profile.tone = profile.preferences.tone;
      profile.goals = profile.preferences.goals;
      state.settings.profile = profile;
      state.settings.workspace.language = normalizeResponseLanguage(profile.preferences.language || profile.language || state.settings.workspace.language);
      saveSettingsSection("profile", "#profileSavedNote", profile.autofill.enabled
        ? "Profile saved. Only selected agents can request the enabled sections."
        : "Profile saved locally. Agent autofill remains off.");
    });
    $("#setMailingSame")?.addEventListener("change", updateMailingAddressVisibility);
    $("#toggleSensitiveProfile")?.addEventListener("click", (event) => {
      const fields = $$(".sensitive-profile-input");
      const reveal = fields.some((field) => field.type === "password");
      fields.forEach((field) => { field.type = reveal ? "text" : "password"; });
      event.currentTarget.textContent = reveal ? "Hide sensitive values" : "Show sensitive values";
    });
    $("#settingsWorkspaceForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const workspaceTimeZoneError = timeZoneFieldError("#setWorkspaceTimezone");
      if (workspaceTimeZoneError) { toast(workspaceTimeZoneError); return; }
      state.settings.workspace = {
        ...(state.settings.workspace || {}),
        defaultPage: $("#setDefaultPage")?.value || "home",
        density: $("#setDensity")?.value || "comfortable",
        dateFormat: $("#setDateFormat")?.value || "friendly",
        timezone: $("#setWorkspaceTimezone")?.value.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone,
        weekStarts: $("#setWeekStarts")?.value || "monday",
        workspaceName: $("#setWorkspaceName")?.value.trim() || "My RuXt workspace",
        language: normalizeResponseLanguage($("#setWorkspaceLanguage")?.value || "English"),
        organizationName: $("#setOrganizationName")?.value.trim() || "",
        workspaceCountry: $("#setWorkspaceCountry")?.value.trim() || "",
        workspaceDescription: $("#setWorkspaceDescription")?.value.trim() || "",
        workspaceCurrency: $("#setWorkspaceCurrency")?.value.trim() || "",
        reduceMotion: Boolean($("#setReduceMotion")?.checked),
        highContrast: Boolean($("#setHighContrast")?.checked),
        homeLayout: {
          showAgents: Boolean($("#setHomeShowAgents")?.checked),
          showRoom: Boolean($("#setHomeShowRoom")?.checked),
          showMessages: Boolean($("#setHomeShowMessages")?.checked),
          showThreads: Boolean($("#setHomeShowThreads")?.checked),
          showActivity: Boolean($("#setHomeShowActivity")?.checked),
          itemsLimit: Number($("#setHomeItemsLimit")?.value || 4)
        },
        agentBehavior: {
          defaultAgent: $("#setDefaultAgent")?.value || "",
          defaultTaskMode: $("#setDefaultTaskMode")?.value || "run",
          autonomyLevel: $("#setAutonomyLevel")?.value || "automatic",
          confirmAppLaunch: $("#setConfirmAppLaunch")?.checked !== false,
          confirmExternalSubmit: $("#setConfirmExternalSubmit")?.checked !== false,
          allowParallelTasks: Boolean($("#setAllowParallelTasks")?.checked),
          autoOpenOutputs: Boolean($("#setAutoOpenOutputs")?.checked),
          keepTaskSteps: $("#setKeepTaskSteps")?.checked !== false
        },
        collaboration: {
          messageFrequency: $("#setMessageFrequency")?.value || "normal",
          quietHoursStart: $("#setQuietHoursStart")?.value || "",
          quietHoursEnd: $("#setQuietHoursEnd")?.value || "",
          ambientChat: $("#setAmbientChat")?.checked !== false,
          autoForumThreads: $("#setAutoForumThreads")?.checked !== false,
          teamExpansion: $("#setTeamExpansion")?.checked !== false,
          supervisorReviews: $("#setSupervisorReviews")?.checked !== false,
          funHubMode: state.settings?.workspace?.collaboration?.funHubMode || "classic",
          funHubSensitiveEvents: $("#setFunHubSensitiveEvents")?.checked === true,
          funHubCasualPrompts: $("#setFunHubCasualPrompts")?.checked === true
        },
        dataPrivacy: {
          retentionDays: Number($("#setRetentionDays")?.value || 0),
          saveChatHistory: $("#setSaveChatHistory")?.checked !== false,
          saveAmbientMessages: $("#setSaveAmbientMessages")?.checked !== false,
          includeProfileExport: Boolean($("#setIncludeProfileExport")?.checked)
        },
        accessibility: {
          textScale: Number($("#setTextScale")?.value || 100),
          keyboardShortcuts: $("#setKeyboardShortcuts")?.checked !== false,
          largeTargets: Boolean($("#setLargeTargets")?.checked)
        },
      };
      state.settings.profile.preferences.language = state.settings.workspace.language;
      state.settings.profile.language = state.settings.workspace.language;
      applyWorkspacePreferences();
      saveSettingsSection("workspace", "#workspaceSavedNote", "Workspace preferences saved.");
    });
    $("#exportWorkspaceBtn")?.addEventListener("click", exportWorkspace);
    $("#importWorkspaceBtn")?.addEventListener("click", () => $("#workspaceImportFile")?.click());
    $("#createBackupBtn")?.addEventListener("click", createManualBackup);
    $("#refreshBackupsBtn")?.addEventListener("click", renderBackupList);
    renderBackupList();
    $("#workspaceImportFile")?.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      await importWorkspace(file);
    });
    $("#clearActivityBtn")?.addEventListener("click", clearActivity);
    $("#settingsToolsForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      state.settings.tools = {
        ...(state.settings.tools || {}),
        preferredTool: $("#setPreferredTool")?.value || "auto",
        defaultProvider: $("#setDefaultProvider")?.value || "auto",
        customServers: Array.isArray(state.settings.tools.customServers) ? state.settings.tools.customServers : [],
        providerPriority: (state.aiCatalog || []).length ? aiPriority() : Array.isArray(state.settings.tools?.providerPriority) ? state.settings.tools.providerPriority : ["codex", "codex-cli", "cursor", "claude", "ollama", "lmstudio", "antigravity", "gemini", "aider"],
        providerEnabled: state.settings.tools?.providerEnabled || { ollama: true, lmstudio: true, codex: true, claude: true, cursor: true, antigravity: true, gemini: true, windsurf: true, aider: true },
        ollamaEndpoint: $("#setOllamaEndpoint")?.value.trim() || "http://127.0.0.1:11434",
        lmStudioEndpoint: $("#setLmStudioEndpoint")?.value.trim() || "http://127.0.0.1:1235/v1",
        chatModel: $("#setChatModel")?.value || "",
        codingModel: $("#setCodingModel")?.value || "",
        roleRouting: { common: "auto", supervisor: "auto", teamLead: "auto", formAgent: "auto", reviewer: "auto", planner: "auto" },
        localOnly: Boolean($("#setLocalOnly")?.checked),
        allowCloudFallback: Boolean($("#setAllowCloudFallback")?.checked),
        missingBehavior: $("#setMissingToolBehavior")?.value || "fallback",
        autoRefresh: Boolean($("#setAutoRefreshTools")?.checked),
        allowLaunch: Boolean($("#setAllowToolLaunch")?.checked),
        notes: $("#setToolsNotes")?.value.trim() || ""
      };
      startToolsMonitor();
      saveSettingsSection("tools", "#toolsSavedNote", "AI Server settings saved.");
    });
    $("#aiCatalog")?.addEventListener("click", async (event) => {
      // Install / sign-in started from a CLI row shows its steps in that row, not in a desktop app's row.
      const row = event.target.closest("[data-ai-row]");
      if (event.target.closest("[data-cli-open],[data-cli-signin]") && row && aiItem(row.dataset.aiRow)?.group !== "desktop") state.aiSetupFrom = null;
      if (await handleCliSetupClick(event)) return; onAiCatalogClick(event);
    });
    $("#aiCatalog")?.addEventListener("change", onAiCatalogChange);
    $("#aiCatalog")?.addEventListener("keydown", (event) => { if (event.key === "Enter" && event.target.dataset?.aiKeyInput) { event.preventDefault(); document.querySelector(`[data-ai-key-save="${CSS.escape(event.target.dataset.aiKeyInput)}"]`)?.click(); } });
    async function handleCliSetupClick(event) {
      const setupButton = event.target.closest("[data-cli-open],[data-cli-close],[data-cli-install],[data-cli-cancel],[data-cli-details],[data-cli-signin],[data-cli-check]");
      if (!setupButton) return false;
      {
        event.preventDefault();
        const d = setupButton.dataset;
        const cs = state.cliSetup;
        try {
          if (d.cliOpen) cs.open = d.cliOpen;
          else if (d.cliClose) cs.open = null;
          else if (d.cliDetails) cs.details = cs.details === d.cliDetails ? null : d.cliDetails;
          else if (d.cliInstall) { setupButton.disabled = true; const { job } = await cliSetupAction("install", d.cliInstall); cs.open = null; if (job) cs.jobs[d.cliInstall] = job; watchCliSetup(); }
          else if (d.cliCancel) { setupButton.disabled = true; await cliSetupAction("cancel", d.cliCancel); }
          else if (d.cliSignin) { setupButton.disabled = true; await cliSetupAction("sign-in", d.cliSignin); followCliSignIn(d.cliSignin); toast(`${TERMINAL_NAME} opened. Sign in there, then come back.`); }
          else if (d.cliCheck) {
            setupButton.disabled = true; setupButton.textContent = "Checking…";
            signInWatch?.stop();
            delete cs.signingIn[d.cliCheck];
            await refreshToolsStatus({ fresh: true });
            const tool = state.toolsSnapshot.find((item) => item.id === d.cliCheck);
            toast(tool?.needsSignIn ? `${providerLabel(d.cliCheck)} still isn’t signed in. Try “Sign in” again.` : `${providerLabel(d.cliCheck)} is ready. RuXt will confirm on its next task.`);
          }
        } catch (error) { toast(error.message); }
        renderToolsPriority();
        return true;
      }
    }
    $("#toolsPriorityList")?.addEventListener("click", async (event) => {
      if (await handleCliSetupClick(event)) return;
      const workspaceButton = event.target.closest("[data-open-provider-workspace]");
      if (workspaceButton) {
        event.preventDefault();
        workspaceButton.disabled = true;
        fetch("/api/tools/open-workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: workspaceButton.dataset.openProviderWorkspace }) })
          .then((response) => response.json().then((payload) => ({ ok: response.ok, payload })))
          .then(({ ok, payload }) => { if (!ok) throw Error(payload.error || "Could not open the agent workspace."); if (payload.provider === "windsurf") { toast(`Opened ${payload.folder || "RuXt outputs"} in Windsurf.`); return; } toast(payload.promptAutoEntered ? `RuXt connect is ready in Cursor. Press Send, then say Hi.` : `Cursor opened the RuXt connect prompt. Type “${payload.connectText || "RUxT connect"}” and press Enter.`); })
          .catch((error) => toast(error.message || "Could not open the agent workspace."))
          .finally(() => { workspaceButton.disabled = false; });
        return;
      }
      const defaultButton = event.target.closest("[data-provider-default]");
      if (defaultButton) {
        event.preventDefault();
        if (state.settings.tools.defaultProvider === defaultButton.dataset.providerDefault) {
          state.settings.tools.defaultProvider = "auto";
          if ($("#setDefaultProvider")) $("#setDefaultProvider").value = "auto";
          renderToolsPriority();
          saveSettingsSection("tools", "#toolsSavedNote", "Default AI Server cleared.").catch((error) => toast(error.message || "Could not clear the default AI Server."));
          return;
        }
        chooseDefaultAiServer(defaultButton.dataset.providerDefault).catch((error) => toast(error.message || "Could not set the default AI server."));
        return;
      }
      const button = event.target.closest("[data-provider-move]");
      if (!button) return;
      const tools = state.settings.tools;
      // Same order as the list on screen (saved priority first, then any server not in it yet).
      const ids = [...$$("#toolsPriorityList [data-provider-toggle]")].map((item) => item.dataset.providerToggle);
      const index = ids.indexOf(button.dataset.providerId); const next = button.dataset.providerMove === "up" ? index - 1 : index + 1;
      if (index < 0 || next < 0 || next >= ids.length) return;
      [ids[index], ids[next]] = [ids[next], ids[index]];
      tools.providerPriority = ids; renderToolsPriority();
      saveSettingsSection("tools", "#toolsSavedNote", `${providerLabel(button.dataset.providerId)} moved ${button.dataset.providerMove}.`).catch((error) => toast(error.message || "Could not save the order."));
    });
    $("#toolsPriorityList")?.addEventListener("click", (event) => {
      const toggle = event.target.closest("[data-provider-toggle]");
      if (!toggle) return;
      const id = toggle.dataset.providerToggle;
      const enabled = !(state.settings.tools.providerEnabled?.[id] !== false);
      state.settings.tools.providerEnabled = { ...(state.settings.tools.providerEnabled || {}), [id]: enabled };
      if (!enabled && state.settings.tools.defaultProvider === id) { state.settings.tools.defaultProvider = "auto"; if ($("#setDefaultProvider")) $("#setDefaultProvider").value = "auto"; }
      renderToolsPriority();
      saveSettingsSection("tools", "#toolsSavedNote", enabled ? `${providerLabel(id)} turned on.` : `${providerLabel(id)} turned off.`).catch((error) => toast(error.message || "Could not update the AI Server."));
    });
    $("#refreshLocalModelsBtn")?.addEventListener("click", refreshLocalModels);
    $("#addCustomServerBtn")?.addEventListener("click", addCustomServer);
    $$("[data-local-guide]").forEach((button) => button.addEventListener("click", () => renderLocalServerGuide(button.dataset.localGuide)));
    $("#refreshLocalSetupBtn")?.addEventListener("click", refreshLocalSetup);
    $("#refreshToolsBtn")?.addEventListener("click", () => {
      refreshToolsStatus();
      toast("Tool status refreshed.");
    });
    $("#settingsModelsPanel")?.addEventListener("submit", (event) => { event.preventDefault(); state.settings.localModels = { preferredRuntime: $("#setModelsRuntime")?.value || "ollama", recommendedModel: $("#setModelsRecommended")?.value || "qwen3:1.7b", autoDownload: Boolean($("#setModelsAutoDownload")?.checked), localOnly: Boolean($("#setModelsLocalOnly")?.checked) }; saveSettingsSection("models", "#modelsSavedNote", "Model settings saved."); });
    $("#refreshModelsSettingsBtn")?.addEventListener("click", async () => { await refreshLocalModels(); if ($("#modelsSettingsStatus")) $("#modelsSettingsStatus").textContent = state.localProviders.map((p) => `${p.name}: ${p.connected ? `${p.models.length} model(s)` : "not connected"}`).join(" · ") || "No local runtimes detected."; });
    $("#settingsIntegrationsPanel")?.addEventListener("submit", (event) => { event.preventDefault(); state.settings.integrations = { browser: Boolean($("#setIntegrationBrowser")?.checked), files: Boolean($("#setIntegrationFiles")?.checked), office: Boolean($("#setIntegrationOffice")?.checked), calendar: Boolean($("#setIntegrationCalendar")?.checked), email: Boolean($("#setIntegrationEmail")?.checked), requirePermission: Boolean($("#setIntegrationPermission")?.checked), rootFolder: $("#setIntegrationRootFolder")?.value.trim() || "" }; saveSettingsSection("integrations", "#integrationsSavedNote", "Local integrations saved."); });
    $("#settingsSecurityPanel")?.addEventListener("submit", (event) => { event.preventDefault(); state.settings.security = { defaultProfileAccess: Boolean($("#setSecurityProfile")?.checked), defaultAutofill: Boolean($("#setSecurityAutofill")?.checked), defaultSubmit: Boolean($("#setSecuritySubmit")?.checked), defaultCommands: Boolean($("#setSecurityCommands")?.checked), emergencyStop: Boolean($("#setSecurityEmergency")?.checked), allowlist: $("#setSecurityAllowlist")?.value.trim() || "" }; saveSettingsSection("security", "#securitySavedNote", "Safety defaults saved."); });
    $("#settingsPrivacyPanel")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const retentionDays = Math.max(0, Math.min(3650, Math.round(Number($("#setPrivacyRetention")?.value || 0)) || 0));
      const backupEnabled = Boolean($("#setPrivacyBackup")?.checked);
      const backupFolder = $("#setPrivacyBackupFolder")?.value.trim() || "";
      if (backupEnabled && !backupFolder) { toast("Add a backup folder, or switch off folder copies."); $("#setPrivacyBackupFolder")?.focus(); return; }
      state.settings.privacy = { ...(state.settings.privacy || {}), secureKeys: true, redactSensitive: Boolean($("#setPrivacyRedact")?.checked), backupEnabled, retentionDays, backupFolder };
      state.settings.workspace.dataPrivacy = { ...(state.settings.workspace.dataPrivacy || {}), retentionDays };
      if ($("#setRetentionDays")) $("#setRetentionDays").value = String(retentionDays);
      saveSettingsSection("privacy", "#privacySavedNote", "Privacy settings saved.").catch(() => {});
    });
    $(".settings-uam-export-card")?.remove();
    const uamKeyState = { key: "", keyId: "", visible: false };
    const renderUamKey = () => {
      const input = $("#uamLocalKey"); const toggle = $("#refreshUamLocalKeyBtn"); const id = $("#uamKeyId");
      if (input) { input.value = uamKeyState.key; input.type = uamKeyState.visible ? "text" : "password"; }
      if (toggle) { toggle.textContent = uamKeyState.visible ? "Hide" : "Show"; toggle.setAttribute("aria-pressed", uamKeyState.visible ? "true" : "false"); }
      if (id) id.textContent = uamKeyState.keyId ? `ID ${uamKeyState.keyId}` : "No key";
    };
    const loadUamKey = async () => {
      try {
        const response = await fetch("/api/uam/key", { cache: "no-store" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.key) throw Error(payload.error || "Could not read the memory key.");
        uamKeyState.key = payload.key; uamKeyState.keyId = payload.keyId || "";
      } catch (error) { if ($("#uamKeyId")) $("#uamKeyId").textContent = "Unavailable"; throw error; }
      renderUamKey();
      return uamKeyState.key;
    };
    state.loadUamKey = () => loadUamKey().catch(() => {});
    $("#refreshUamLocalKeyBtn")?.addEventListener("click", async () => {
      if (!uamKeyState.key) await loadUamKey().catch((error) => toast(error.message));
      uamKeyState.visible = !uamKeyState.visible; renderUamKey();
    });
    $("#copyUamLocalKeyBtn")?.addEventListener("click", async () => {
      try {
        const key = uamKeyState.key || await loadUamKey();
        await navigator.clipboard.writeText(key);
        toast("Memory key copied. Keep it somewhere private.");
      } catch (error) { toast("Could not copy automatically. Click Show and copy the key by hand."); }
    });
    $("#useUamImportedKeyBtn")?.addEventListener("click", async () => {
      const field = $("#uamImportedKey"); const key = field?.value.trim() || "";
      if (!key) { toast("Paste the key from the other RuXt first."); field?.focus(); return; }
      if (key.length < 32) { toast("That key is too short. A RuXt memory key has at least 32 characters."); return; }
      if (key === uamKeyState.key) { toast("This is already the key RuXt is using."); return; }
      if (!confirm("Replace the shared memory key?\n\nMemory saved with the current key will not open until you switch back. RuXt keeps a copy of the current key in its data folder.")) return;
      const button = $("#useUamImportedKeyBtn"); if (button) { button.disabled = true; button.textContent = "Replacing…"; }
      try {
        const response = await fetch("/api/uam/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw Error(payload.error || "Could not use this memory key.");
        if (field) field.value = "";
        const details = $(".sx-key-replace"); if (details) details.open = false;
        await loadUamKey().catch(() => {});
        addActivity("Memory key replaced", `Now using key ${payload.keyId || ""}`.trim(), { type: "settings" });
        toast(payload.previousKeySaved ? "Memory key replaced. The previous key was saved in the RuXt data folder." : "Memory key replaced.");
      } catch (error) { toast(error.message || "Could not use this memory key."); }
      finally { if (button) { button.disabled = false; button.textContent = "Replace key"; } }
    });
    $$("[data-settings-jump]").forEach((button) => button.addEventListener("click", () => showSettingsTab(button.dataset.settingsJump)));
    $("#runDiagnosticsBtn")?.addEventListener("click", runSettingsDiagnostics);
    $("#settingsAutomationPanel")?.addEventListener("submit", (event) => { event.preventDefault(); state.settings.automation = { enabled: Boolean($("#setAutomationEnabled")?.checked), schedule: $("#setAutomationSchedule")?.value || "manual", time: $("#setAutomationTime")?.value || "09:00", dryRun: Boolean($("#setAutomationDryRun")?.checked), requireApproval: Boolean($("#setAutomationApproval")?.checked), pauseWhenLocked: Boolean($("#setAutomationLocked")?.checked), pauseWhenIdle: Boolean($("#setAutomationIdle")?.checked), retryFailed: Boolean($("#setAutomationRetry")?.checked), maxRetries: Math.max(0, Math.min(5, Number.isFinite(Number($("#setAutomationRetries")?.value)) && $("#setAutomationRetries")?.value !== "" ? Number($("#setAutomationRetries").value) : 2)), maxConcurrency: Math.max(1, Math.min(5, Number($("#setAutomationConcurrency")?.value || 1))) }; Promise.resolve(saveSettingsSection("automation", "#automationSavedNote", "Automation settings saved.")).then(() => loadAutomation(), () => loadAutomation()); });
    $("#restartDiagnosticsBridgeBtn")?.addEventListener("click", restartBridgeViaKeeper);
    ["#setDiagnosticsVerbose", "#setDiagnosticsRetention"].forEach((selector) => $(selector)?.addEventListener("change", () => { state.settings.diagnostics = { verboseLogs: Boolean($("#setDiagnosticsVerbose")?.checked), retainLogsDays: Math.max(1, Math.min(90, Number($("#setDiagnosticsRetention")?.value || 7))) }; Promise.resolve(saveSettingsSection("diagnostics", "#diagnosticsSavedNote", "Diagnostics settings saved.")).then(() => loadDiagnosticsLogs(), () => null); }));
    $("#settingsNotificationsForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      state.settings.notifications = {
        messages: Boolean($("#setNotifyMessages")?.checked),
        threads: Boolean($("#setNotifyThreads")?.checked),
        decisions: Boolean($("#setNotifyDecisions")?.checked),
        tools: Boolean($("#setNotifyTools")?.checked),
        sound: Boolean($("#setNotifySound")?.checked),
        soundProfile: ($("#setSoundProfile")?.value === "custom" && !state.settings.notifications.customSoundData) ? "chime" : ($("#setSoundProfile")?.value || "chime"),
        soundVolume: Number($("#setSoundVolume")?.value || 12) / 100,
        customSoundData: state.settings.notifications.customSoundData || "",
        customSoundName: state.settings.notifications.customSoundName || "",
        soundOnTaskComplete: Boolean($("#setSoundOnTaskComplete")?.checked),
        soundOnTaskError: Boolean($("#setSoundOnTaskError")?.checked),
        soundOnDecision: Boolean($("#setSoundOnDecision")?.checked),
        soundOnMessage: Boolean($("#setSoundOnMessage")?.checked),
        soundOnApproval: Boolean($("#setSoundOnApproval")?.checked),
        soundOnThread: Boolean($("#setSoundOnThread")?.checked)
      };
      saveSettingsSection("notifications", "#notificationsSavedNote", "Notification preferences saved.");
    });
    $("#settingsAboutForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      state.settings.about = {
        ...(state.settings.about || {}),
        title: $("#setAboutTitle")?.value.trim() || "RuXt",
        description: $("#setAboutDescription")?.value.trim() || "",
        copyright: $("#setAboutCopyright")?.value.trim() || "© 2026 RuXt contributors. Open source under the MIT License.",
        license: $("#setAboutLicense")?.value.trim() || state.settings.about.license,
        idea: $("#setAboutIdea")?.value.trim() || ""
      };
      fillSettingsForms(); saveSettingsSection("about", "#aboutSavedNote", "About information saved.");
    });
    $("#generateAboutBtn")?.addEventListener("click", async () => {
      const btn = $("#generateAboutBtn"); if (btn) { btn.disabled = true; btn.textContent = "Rewriting…"; }
      try {
        const response = await fetch("/api/about/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: $("#setAboutTitle")?.value || "RuXt", idea: $("#setAboutIdea")?.value || $("#setAboutDescription")?.value || "a private local AI workspace" }) });
        const payload = await response.json(); if (!response.ok || payload.error) throw Error(payload.error || "Could not rewrite About text.");
        const about = payload.about || {};
        if ($("#setAboutDescription")) $("#setAboutDescription").value = about.description || $("#setAboutDescription").value;
        if ($("#setAboutLicense")) $("#setAboutLicense").value = about.license || $("#setAboutLicense").value;
        fillSettingsForms(); toast("About text rewritten. Save About to keep it.");
      } catch (error) { toast(error.message || "Could not rewrite About text."); }
      finally { if (btn) { btn.disabled = false; btn.textContent = "Rewrite with AI Server"; } }
    });
    $("#setSoundVolume")?.addEventListener("input", (event) => {
      if ($("#setSoundVolumeValue")) $("#setSoundVolumeValue").textContent = `${event.target.value}%`;
    });
    $("#customSoundInput")?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      if (!/^audio\//.test(file.type || "") && !/\.(mp3|wav|m4a|aac|ogg|oga|flac|aiff?)$/i.test(file.name)) { toast("Please choose an audio file, such as MP3 or WAV."); event.target.value = ""; return; }
      if (file.size > 2 * 1024 * 1024) { toast("Please choose a sound smaller than 2 MB."); event.target.value = ""; return; }
      const reader = new FileReader();
      reader.onload = () => {
        state.settings.notifications.customSoundData = String(reader.result || "");
        state.settings.notifications.customSoundName = file.name;
        state.settings.notifications.soundProfile = "custom";
        if ($("#setSoundProfile")) $("#setSoundProfile").value = "custom";
        renderSoundUploadState();
        toast("Sound uploaded locally. Save sound settings to keep it.");
      };
      reader.readAsDataURL(file);
    });
    const soundDrop = $("#soundDropZone");
    if (soundDrop) {
      ["dragenter", "dragover"].forEach((type) => soundDrop.addEventListener(type, (event) => { event.preventDefault(); soundDrop.classList.add("is-dragging"); }));
      ["dragleave", "drop"].forEach((type) => soundDrop.addEventListener(type, () => soundDrop.classList.remove("is-dragging")));
      soundDrop.addEventListener("drop", (event) => {
        event.preventDefault();
        const input = $("#customSoundInput"); const files = event.dataTransfer?.files;
        if (!input || !files?.length) return;
        try { input.files = files; } catch (_) { return; }
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
    $("#previewSoundBtn")?.addEventListener("click", () => {
      const savedSound = { ...state.settings.notifications };
      state.settings.notifications.soundProfile = $("#setSoundProfile")?.value || "chime";
      state.settings.notifications.soundVolume = Number($("#setSoundVolume")?.value || 12) / 100;
      completionSound({ force: true });
      state.settings.notifications = savedSound;
    });
    $("#clearCustomSoundBtn")?.addEventListener("click", () => {
      state.settings.notifications.customSoundData = "";
      state.settings.notifications.customSoundName = "";
      if ($("#setSoundProfile")) $("#setSoundProfile").value = "chime";
      if ($("#customSoundInput")) $("#customSoundInput").value = "";
      state.settings.notifications.soundProfile = "chime";
      renderSoundUploadState();
      toast("Custom sound removed. Save sound settings to keep it.");
    });
    $("#settingsSoundForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      state.settings.notifications = {
        ...state.settings.notifications,
        sound: $("#setNotifySound")?.checked !== false,
        soundProfile: ($("#setSoundProfile")?.value === "custom" && !state.settings.notifications.customSoundData) ? "chime" : ($("#setSoundProfile")?.value || "chime"),
        soundVolume: Number($("#setSoundVolume")?.value || 12) / 100,
        soundOnTaskComplete: Boolean($("#setSoundOnTaskComplete")?.checked),
        soundOnTaskError: Boolean($("#setSoundOnTaskError")?.checked),
        soundOnDecision: Boolean($("#setSoundOnDecision")?.checked),
        soundOnMessage: Boolean($("#setSoundOnMessage")?.checked),
        soundOnApproval: Boolean($("#setSoundOnApproval")?.checked),
        soundOnThread: Boolean($("#setSoundOnThread")?.checked)
      };
      state.settings.workspace.collaboration = {
        ...(state.settings.workspace.collaboration || {}),
        quietHoursStart: $("#setQuietHoursStartCustomize")?.value || "",
        quietHoursEnd: $("#setQuietHoursEndCustomize")?.value || "",
        focusMode: Boolean($("#setFocusModeCustomize")?.checked)
      };
      saveSettingsSection("notifications", "#soundSavedNote", "Sound settings saved.");
    });
    $("#setCustomizeScale")?.addEventListener("input", (event) => { if ($("#setCustomizeScaleValue")) $("#setCustomizeScaleValue").textContent = `${event.target.value}%`; });
    $("#setAgentAccentAgent")?.addEventListener("change", () => {
      const agentId = $("#setAgentAccentAgent")?.value;
      if ($("#setAgentAccentColor")) $("#setAgentAccentColor").value = state.settings.theme.agentAccents?.[agentId] || state.settings.theme.customAccent || "#1967ff";
    });
    $("#saveCustomizationBtn")?.addEventListener("click", async () => {
      state.settings.theme.customAccent = $("#setCustomizeAccent")?.value || "";
      const accentAgent = $("#setAgentAccentAgent")?.value;
      state.settings.theme.agentAccents = { ...(state.settings.theme.agentAccents || {}), ...(accentAgent ? { [accentAgent]: $("#setAgentAccentColor")?.value || state.settings.theme.customAccent } : {}) };
      state.settings.workspace.density = $("#setCustomizeDensity")?.value || "comfortable";
      state.settings.workspace.reduceMotion = Boolean($("#setCustomizeReducedMotion")?.checked);
      state.settings.workspace.highContrast = Boolean($("#setCustomizeHighContrast")?.checked);
      state.settings.workspace.accessibility = { ...(state.settings.workspace.accessibility || {}), textScale: Number($("#setCustomizeScale")?.value || 100) };
      applyWorkspacePreferences();
      applyThemeFromSettings();
      try { await saveSettingsSection("customize", "#customizationSavedNote", "Workspace look saved."); } catch (_) {}
    });
    $("#exportThemeBtn")?.addEventListener("click", () => downloadJson("ruxt-theme.json", { theme: state.settings.theme, workspace: { density: state.settings.workspace.density, reduceMotion: state.settings.workspace.reduceMotion, highContrast: state.settings.workspace.highContrast, textScale: state.settings.workspace.accessibility?.textScale || 100 } }));
    $("#importThemeBtn")?.addEventListener("click", () => $("#themeImportInput")?.click());
    $("#themeImportInput")?.addEventListener("change", async (event) => {
      const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
      try {
        const imported = JSON.parse(await file.text());
        if (imported.theme && typeof imported.theme === "object") state.settings.theme = { ...state.settings.theme, ...imported.theme };
        if (imported.workspace && typeof imported.workspace === "object") state.settings.workspace = { ...state.settings.workspace, ...imported.workspace, accessibility: { ...(state.settings.workspace.accessibility || {}), textScale: imported.workspace.textScale || state.settings.workspace.accessibility?.textScale || 100 } };
        fillSettingsForms(); applyThemeFromSettings(); renderThemeLibrary(); toast("Customization imported. Save look to keep it.");
      } catch (_) { toast("That customization file could not be imported."); }
    });
    $("#setAccessibilityScale")?.addEventListener("input", (event) => { if ($("#setAccessibilityScaleValue")) $("#setAccessibilityScaleValue").textContent = `${event.target.value}%`; });
    $("#settingsBrandingForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      state.settings.workspace = {
        ...(state.settings.workspace || {}),
        workspaceName: $("#setCustomizeWorkspaceName")?.value.trim() || "My RuXt workspace",
        organizationName: $("#setCustomizeOrganizationName")?.value.trim() || "",
      };
      state.settings.theme = {
        ...(state.settings.theme || {}),
        customAccent: $("#setCustomizeBrandAccent")?.value || "",
        tagline: $("#setCustomizeTagline")?.value.trim() || "Your local AI workspace",
        brandingIdea: $("#setBrandingIdea")?.value.trim() || "",
      };
      syncWorkspaceBrandingFields();
      applyWorkspacePreferences();
      applyThemeFromSettings();
      try { await saveSettingsSection("branding", "#brandingSavedNote", "Branding saved."); } catch (_) {}
    });
    $("#generateBrandingBtn")?.addEventListener("click", async () => {
      const btn = $("#generateBrandingBtn");
      if (btn) { btn.disabled = true; btn.textContent = "Generating…"; }
      try {
        const response = await fetch("/api/branding/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: $("#setCustomizeWorkspaceName")?.value || "RuXt", idea: $("#setBrandingIdea")?.value || "a calm, modern AI workspace" }) });
        const payload = await response.json();
        if (!response.ok || payload.error) throw Error(payload.error || "Could not generate branding.");
        const branding = payload.branding || {};
        state.settings.theme.logo = branding.logo || state.settings.theme.logo;
        state.settings.theme.favicon = branding.favicon || state.settings.theme.favicon;
        state.settings.theme.tagline = branding.tagline || state.settings.theme.tagline;
        state.settings.theme.brandingIdea = $("#setBrandingIdea")?.value.trim() || "";
        applyThemeFromSettings();
        toast("Logo and favicon generated. Save branding to keep them.");
      } catch (error) { toast(error.message || "Could not generate branding."); }
      finally { if (btn) { btn.disabled = false; btn.textContent = "Generate with AI"; } }
    });
    $("#resetBrandingBtn")?.addEventListener("click", () => {
      state.settings.theme.logo = "./ruxt-logo.png"; state.settings.theme.favicon = RUXT_FAVICON; state.settings.theme.tagline = "Your local AI workspace"; state.settings.theme.brandingIdea = "";
      applyThemeFromSettings(); fillSettingsForms(); toast("Branding reset.");
    });
    const readBrandingFile = (file, callback) => {
      if (!file) return;
      if (file.size > 4 * 1024 * 1024) { toast("Please choose an image smaller than 4 MB."); return; }
      const reader = new FileReader(); reader.onload = () => callback(String(reader.result || "")); reader.readAsDataURL(file);
    };
    $("#brandingLogoInput")?.addEventListener("change", async (event) => {
      readBrandingFile(event.target.files?.[0], async (dataUrl) => {
        try { const response = await fetch("/api/themes/logo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dataUrl, fileName: event.target.files?.[0]?.name || "logo" }) }); const payload = await response.json(); if (!response.ok || payload.error) throw Error(payload.error || "Could not save logo."); state.settings.theme.logo = payload.logo; applyThemeFromSettings(); toast("Logo uploaded. Save branding to keep it."); } catch (error) { toast(error.message || "Could not upload logo."); }
      });
    });
    $("#brandingFaviconInput")?.addEventListener("change", (event) => readBrandingFile(event.target.files?.[0], (dataUrl) => { state.settings.theme.favicon = dataUrl; applyThemeFromSettings(); toast("Favicon uploaded. Save branding to keep it."); }));
    $("#settingsAccessibilityForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      state.settings.workspace.reduceMotion = Boolean($("#setAccessibilityReducedMotion")?.checked);
      state.settings.workspace.highContrast = Boolean($("#setAccessibilityHighContrast")?.checked);
      state.settings.workspace.accessibility = { ...(state.settings.workspace.accessibility || {}), textScale: Number($("#setAccessibilityScale")?.value || 100), largeTargets: Boolean($("#setAccessibilityLargeTargets")?.checked), keyboardShortcuts: Boolean($("#setAccessibilityKeyboard")?.checked) };
      applyWorkspacePreferences(); saveSettingsSection("workspace", "#accessibilitySavedNote", "Accessibility settings saved.");
    });
    $("#settingsLayoutForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      state.settings.workspace.density = $("#setLayoutDensity")?.value || "comfortable";
      state.settings.workspace.defaultPage = $("#setLayoutDefaultPage")?.value || "home";
      state.settings.workspace.homeLayout = { ...(state.settings.workspace.homeLayout || {}), showAgents: $("#setLayoutShowAgents")?.checked !== false, showRoom: $("#setLayoutShowRoom")?.checked !== false, showMessages: $("#setLayoutShowMessages")?.checked !== false, showThreads: $("#setLayoutShowThreads")?.checked !== false, showActivity: $("#setLayoutShowActivity")?.checked !== false };
      applyWorkspacePreferences(); saveSettingsSection("workspace", "#layoutSavedNote", "Layout settings saved.");
    });
    $("#themeLibrary")?.addEventListener("click", (event) => {
      const actionEl = event.target.closest("[data-theme-action]");
      const card = event.target.closest("[data-theme-id]");
      if (!card) return;
      const themeId = card.getAttribute("data-theme-id");
      const action = actionEl?.getAttribute("data-theme-action") || "apply";
      if (action === "delete") {
        event.stopPropagation();
        removeCustomTheme(themeId);
        saveSettingsSection("theme", "#themeSavedNote", "Theme removed.");
        return;
      }
      activateTheme(themeId);
      saveSettingsSection("theme", "#themeSavedNote", "Atmosphere applied.");
    });
    $("#themeLibrary")?.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest("[data-theme-id]");
      if (!card) return;
      event.preventDefault();
      activateTheme(card.getAttribute("data-theme-id"));
      saveSettingsSection("theme", "#themeSavedNote", "Atmosphere applied.");
    });
    $("#settingsThemeForm")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const idea = $("#setThemeIdea")?.value.trim() || "";
      if (!idea) {
        toast("Describe the atmosphere you want, then compose it.");
        return;
      }
      const btn = $("#createThemeBtn");
      const note = $("#themeSavedNote");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Composing with AI…";
      }
      if (note) note.textContent = "Bridge AI tool is inventing colors, motion, and layout atmosphere…";
      let theme;
      let noteText = "Atmosphere composed locally.";
      const previousTheme = JSON.parse(JSON.stringify(state.settings.theme || {}));
      try {
        const response = await fetch("/api/themes/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idea, provider: state.settings?.tools?.defaultProvider || "auto" })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.error) throw Error(payload.error || "Could not create theme.");
        if (!payload.theme || typeof payload.theme !== "object" || !payload.theme.id || !payload.theme.vars) {
          throw Error("The theme service returned an incomplete theme. Nothing was saved or applied.");
        }
        theme = payload.theme;
        noteText = theme.note || noteText;
      } catch (error) {
        const built = themeFromIdea(idea);
        theme = {
          id: `theme_${Date.now().toString(36)}`,
          name: idea.split(/\s+/).slice(0, 3).map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ") || "Custom theme",
          summary: "Local bridge atmosphere with motion and styling.",
          idea,
          source: "local",
          createdAt: Date.now(),
          vars: built.vars,
          css: "",
          motion: /pulse/.test(idea.toLowerCase()) ? "pulse" : "drift",
          treatment: {
            radius: "soft",
            cards: /lift|float/.test(idea.toLowerCase()) ? "lift" : "flat",
            brand: /glow/.test(idea.toLowerCase()) ? "glow" : "plain",
            decorations: ["orbs", "grain"]
          },
          logo: null
        };
        noteText = "Atmosphere composed locally.";
      }
      try {
        upsertCustomTheme(theme);
        activateTheme(theme.id, { idea: theme.idea || idea, css: theme.css || "", motion: theme.motion || "drift", treatment: theme.treatment });
        await saveSettingsSection("theme", "#themeSavedNote", noteText);
        if ($("#setThemeIdea")) $("#setThemeIdea").value = "";
      } catch (error) {
        state.settings.theme = previousTheme;
        applyThemeFromSettings();
        renderThemeLibrary();
        if (note) note.textContent = error.message || "Theme could not be saved.";
        toast(error.message || "Theme could not be saved.");
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Compose with AI";
        }
      }
    });
    $("#resetThemeBtn")?.addEventListener("click", () => {
      activateTheme("ruxt", { idea: "" });
      if ($("#setThemeIdea")) $("#setThemeIdea").value = "";
      saveSettingsSection("theme", "#themeSavedNote", "Reset to RuXt green.");
    });
    $("#changeLogoBtn")?.addEventListener("click", () => $("#themeLogoInput")?.click());
    $("#resetLogoBtn")?.addEventListener("click", () => {
      state.settings.theme.logo = "./ruxt-logo.png";
      applyWorkspaceLogo(state.settings.theme.logo);
      saveSettingsSection("theme", "#themeSavedNote", "Logo reset to RuXt.");
    });
    $("#themeLogoInput")?.addEventListener("change", async (event) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      if (!/^image\/(png|jpeg|jpg|webp|svg\+xml)$/i.test(file.type)) {
        toast("Use a PNG, JPG, WEBP, or SVG logo.");
        return;
      }
      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(Error("Could not read logo file."));
          reader.readAsDataURL(file);
        });
        const response = await fetch("/api/themes/logo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dataUrl, fileName: file.name })
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.error) throw Error(payload.error || "Could not save logo.");
        state.settings.theme.logo = payload.logo;
        applyWorkspaceLogo(payload.logo);
        await saveSettingsSection("theme", "#themeSavedNote", "Logo updated.");
      } catch (error) {
        toast(error.message || "Could not update logo.");
      }
    });
    document.addEventListener("keydown", (event) => {
      const target = event.target;
      const typing = target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
      if (!typing && state.settings?.workspace?.accessibility?.keyboardShortcuts !== false && (event.metaKey || event.ctrlKey)) {
        const pages = ["home", "agents", "dual", "games", "forum", "settings"]; // same order as the menu
        const index = Number(event.key) - 1;
        if (index >= 0 && index < pages.length) {
          event.preventDefault();
          showPage(pages[index]);
          render();
          return;
        }
      }

      else if (event.key === "Escape" && !$("#agentOverlay")?.hidden) {
        // Don't kick users out of a custom agent classroom with Escape —
        // that felt like an automatic jump home mid-task.
        const customOpen = !$("#agentCustomWorkspace")?.hidden;
        if (customOpen) return;
        leaveAgentWorkspace();
      } else if (event.key === "Escape" && state.selectedThreadId) { closeThreadDetail(); renderForum(); }
    });
  }

  function profileHasOwnName(profile) {
    const name = String(profile?.personal?.preferredName || profile?.preferredName || profile?.personal?.fullName || profile?.fullName || "").trim();
    return Boolean(name);
  }

  function setOwnerName(firstName, account = null) {
    const name = String(firstName || "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!name) return false;
    const profile = state.settings.profile = state.settings.profile || {};
    profile.personal = profile.personal || {};
    profile.preferredName = name;
    profile.personal.preferredName = name;
    if (!String(profile.fullName || "").trim()) profile.fullName = name;
    if (!String(profile.personal.fullName || "").trim()) profile.personal.fullName = name;
    if (!profile.personal.firstName) profile.personal.firstName = name.split(" ")[0];
    if (account) profile.ruxtAccount = account;
    return true;
  }

  // First run: use the first name from the ruxt.org account that downloaded
  // this copy (ruxt-owner.json), once. Later edits in Settings always win.
  // With no download identity and no saved name, ask once.
  async function applyOwnerIdentity() {
    const profile = state.settings?.profile || {};
    let owner = null;
    try { owner = (await (await fetch("/api/ruxt-owner", { cache: "no-store" })).json())?.owner || null; } catch (_) {}
    const current = String(profile.personal?.preferredName || profile.preferredName || "").trim();
    const alreadyApplied = owner && profile.ruxtAccount?.issuedAt === owner.issuedAt;
    if (owner?.firstName && !alreadyApplied && (!profileHasOwnName(profile))) {
      const account = { username: owner.username || "", issuedAt: owner.issuedAt || "", appliedAt: new Date().toISOString() };
      if (owner.nameConfirmed === false) {
        const chosen = await askOwnerName(owner.firstName);
        setOwnerName(chosen || owner.firstName, account);
      } else {
        setOwnerName(owner.firstName, account);
      }
      await saveState(true).catch(() => {});
      return true;
    }
    if (!profileHasOwnName(profile) && !profile.namePromptDismissed) {
      const chosen = await askOwnerName("");
      if (chosen) setOwnerName(chosen);
      else profile.namePromptDismissed = true;
      await saveState(true).catch(() => {});
      return Boolean(chosen);
    }
    return false;
  }

  function askOwnerName(suggested = "") {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "owner-name-dialog";
      dialog.innerHTML = `<form method="dialog"><span class="owner-name-mark" aria-hidden="true">✦</span><h2>What should your agents call you?</h2><p>Your agents use this name when they greet you and talk about your work. You can change it later in Settings → Profile.</p><label><span>Your first name</span><input name="ownerName" maxlength="60" autocomplete="given-name" required value="${escapeHtml(suggested)}" placeholder="First name" /></label><div class="owner-name-actions"><button type="button" class="h5-btn" value="skip">Not now</button><button type="submit" class="h5-btn primary" value="save">Continue</button></div></form>`;
      document.body.appendChild(dialog);
      const input = dialog.querySelector("input");
      const finish = (value) => { dialog.close(); dialog.remove(); resolve(value); };
      dialog.querySelector('[value="skip"]').addEventListener("click", () => finish(""));
      dialog.addEventListener("cancel", (event) => { event.preventDefault(); finish(""); });
      dialog.querySelector("form").addEventListener("submit", (event) => { event.preventDefault(); const value = input.value.trim(); if (value) finish(value); });
      dialog.showModal();
      setTimeout(() => { input.focus(); input.select(); }, 30);
    });
  }

  // "Open with RuXt" on ruxt.org opens http://localhost:1234/?install=<package link>&agent=<slug>.
  // Any web page can open such a link, so only ruxt.org packages are accepted, and nothing is fetched
  // or installed until the person says yes here.
  const INSTALL_ORIGINS = ["https://members.ruxt.org", "https://team.ruxt.org", "https://admin.ruxt.org"];

  // A .ruxt file double-clicked on this computer (or `ruxt install`) waits in RuXt's agent inbox.
  async function openLocalInboxPackage(params) {
    const id = String(params.get("id") || "").replace(/[^a-f0-9]/g, "").slice(0, 24);
    params.delete("install");
    params.delete("id");
    history.replaceState(history.state, "", location.pathname + (params.toString() ? `?${params}` : "") + location.hash);
    if (!id) return;
    try {
      const response = await fetch(`/api/agent-inbox?id=${id}`, { cache: "no-store" });
      if (!response.ok) throw Error((await response.json().catch(() => ({}))).error || "Could not open this agent package.");
      const name = decodeURIComponent(response.headers.get("X-RuXt-File-Name") || "agent.ruxt");
      const blob = await response.blob();
      openImport();
      await preparePackageUpload(new File([blob], name));
    } catch (error) {
      toast(error.message || "Could not open this agent package.");
    }
  }

  async function handleInstallLink() {
    const params = new URLSearchParams(location.search);
    const raw = params.get("install");
    if (!raw) return;
    if (raw === "local") return openLocalInboxPackage(params);
    const slug = String(params.get("agent") || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 80);
    params.delete("install");
    params.delete("agent");
    history.replaceState(history.state, "", location.pathname + (params.toString() ? `?${params}` : "") + location.hash);
    let link;
    try { link = new URL(raw); } catch (_) { return toast("That RuXt link is not valid."); }
    if (!INSTALL_ORIGINS.includes(link.origin)) return toast("RuXt only opens agent packages from ruxt.org.");
    const installed = slug && agentById(slug);
    if (installed && !window.confirm(`${installed.name} is already in your team.\n\nOK: check the package from ${link.host} for an update.\nCancel: just open ${installed.name}.`)) {
      return openAgent(installed.id);
    }
    if (!installed && !window.confirm(`Add the agent "${slug || "from this link"}" from ${link.host} to RuXt?\n\nOnly continue if you just clicked "Open with RuXt" yourself.`)) return;
    try {
      const response = await fetch(link.href, { credentials: "omit", cache: "no-store" });
      if (!response.ok) throw Error((await response.text()).slice(0, 200) || "The package could not be downloaded.");
      const blob = await response.blob();
      if (blob.size > 25 * 1024 * 1024) throw Error("Agent packages must be 25 MB or smaller.");
      openImport();
      await preparePackageUpload(new File([blob], `${slug || "agent"}.ruxt`));
    } catch (error) {
      toast(error.message || "Could not open this agent.");
    }
  }

  async function boot() {
    bindUi();
    applyPackageExtensionHints();
    if (new URLSearchParams(location.search).get("embedded") === "1") {
      document.documentElement.classList.add("ruxt-embedded");
      document.body.classList.add("ruxt-embedded");
    }
    await loadWorkspace();
    if (window.RuxtOnboarding?.shouldRun?.(state)) {
      await window.RuxtOnboarding.run({
        state, saveState, setOwnerName, escapeHtml, loadWorkspace,
        toast,
        onDone: () => { render(); refreshToolsStatus().catch(() => {}); openFinalCheck(); },
        aiCatalog: {
          refresh: (fresh = false) => refreshToolsStatus({ fresh }),
          watchSignIn, signInLinkHtml, signInHelp,
          item: aiItem,
          name: aiServerName,
          pickable: aiPickable,
          markup: (selected, filter) => aiCatalogMarkup({ selected, filter, actions: (item) => aiPickActions(item, selected) })
        }
      });
    } else {
      await applyOwnerIdentity().catch(() => false);
    }
    startToolsMonitor();
    startUpdateMonitor();
    finishUpdateIfNeeded();
    await ensureColleagueGreetings().catch(() => 0);
    await maybeAnnounceTeamExpansion({ quiet: true }).catch(() => 0);
    startAmbientPeerChat();
    startAgentReplyLoop();
    render();
    const configuredPage = defaultPageChoice(state.settings?.workspace?.defaultPage);
    let rememberedPage = "";
    try { rememberedPage = sessionStorage.getItem("ruxt:last-page") || ""; } catch (_) {}
    const validPages = ["home", "agents", "messages", "inbox", "servers", "dual", "games", "forum", "settings"];
    const rememberedAgentId = (() => { try { return sessionStorage.getItem("ruxt:last-agent-id") || ""; } catch (_) { return ""; } })();
    if (rememberedPage === "agent" && rememberedAgentId && agentById(rememberedAgentId)) openAgent(rememberedAgentId);
    else showPage(validPages.includes(rememberedPage) ? rememberedPage : (validPages.includes(configuredPage) ? configuredPage : "home"));    document.documentElement.classList.remove("ruxt-booting"); setTimeout(startAutomationWatch, 4000);
    if (!document.getElementById("onboarding-root")) openFinalCheck();  // setup ended, but its final check did not
    handleInstallLink().catch((error) => console.error(error));
  }

  // Bridge for the redesigned Games section (dist/games.js). Exposes the existing
  // game engines and workspace helpers without duplicating their logic.
  window.RuxtGamesBridge = {
    chess: { initial: chessInitialBoard, side: chessPieceSide, legal: chessLegalMovesForSession, available: chessAvailableMovesForSession, inCheck: chessIsInCheck, after: chessBoardAfterMove, score: chessBoardScore, choose: chooseChessMove, move: moveChessPiece },
    agents: (gameId) => gameAgentPool(gameId),
    agentById: (id) => state.agents.find((agent) => agent.id === id) || null,
    owner: () => ({ name: ownerName(), first: ownerFirstName() }),
    avatar: (agent, className) => avatarHtml(agent, className),
    escape: (value) => escapeHtml(value),
    toast: (message) => toast(message),
    soundEnabled: () => state.settings?.notifications?.sound !== false,
    reduceMotion: () => Boolean(state.settings?.workspace?.reduceMotion) || matchMedia("(prefers-reduced-motion: reduce)").matches,
    showPage: (page) => showPage(page),
    ttt: { lines: ticLines, winner: (board) => gameWinner(board, ticLines), best: bestTicMove },
    connect: { winner: connectWinner, drop: simulateConnectDrop, best: bestConnectColumn },
    checkers: { initial: checkersInitialBoard, side: checkersSide, moves: checkersMoves, available: checkersAvailableMoves, after: checkersBoardAfterMove, score: checkersBoardScore, choose: chooseCheckerMove },
    word: { board: wordDuelBoard, value: (board, item, owner) => wordDuelValue({ board }, item, owner) },
    logic: { board: logicGridBoard },
    announceResult: ({ gameId, players, winner, eventId }) => {
      showGameCelebration({ gameId, players, winner: winner === "draw" ? "draw" : winner === 0 ? "X" : "O", eventId, quiet: true });
    }
  };
  document.dispatchEvent(new CustomEvent("ruxt:games-bridge-ready"));

  boot().catch((error) => {
    console.error(error);
    toast("Could not load workspace data.");
    render();
    showPage("home");
  });
})();
