(function (root) {
  const FS = (root.FlowSketch = root.FlowSketch || {});

  FS.icons = {
    chat: '<path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M8 9h8M8 12.5h5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
    network: '<rect x="8.5" y="3" width="7" height="5.5" rx="1.5"/><rect x="2.5" y="15.5" width="7" height="5.5" rx="1.5"/><rect x="14.5" y="15.5" width="7" height="5.5" rx="1.5"/><path d="M12 8.5V12M6 15.5V14a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1.5"/>',
    robot: '<rect x="4" y="8" width="16" height="12" rx="3.5"/><path d="M12 8V5M9.5 16.5h5M1.8 12.5v3M22.2 12.5v3"/><circle cx="12" cy="3.6" r="1.4"/><path d="M9 12.4v.8M15 12.4v.8"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2.5"/><rect x="10" y="10" width="4" height="4" rx="1"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
    database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.7"/><path d="M4.5 5.5v13c0 1.5 3.4 2.7 7.5 2.7s7.5-1.2 7.5-2.7v-13M4.5 12c0 1.5 3.4 2.7 7.5 2.7s7.5-1.2 7.5-2.7"/>',
    toolbox: '<rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M8.5 8V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v2M3 13.5h18M12 12v3"/>',
    book: '<path d="M12 6.5C10 4.8 7 4.3 3 4.5v14c4-.2 7 .3 9 2 2-1.7 5-2.2 9-2v-14c-4-.2-7 .3-9 2zM12 6.5v14"/>',
    plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
    branch: '<circle cx="4.5" cy="12" r="1.8"/><path d="M6.3 12H9c4 0 3-6 7-6h4M9 12c4 0 3 6 7 6h4M17.5 3.5 20 6l-2.5 2.5M17.5 15.5 20 18l-2.5 2.5"/>',
    person: '<circle cx="9.5" cy="8" r="3.7"/><path d="M3 20.5a6.5 6.5 0 0 1 13 0M15.5 11.5l2 2 4-4"/>',
    merge: '<path d="M4 6h3c4 0 3 6 7 6h6M4 18h3c4 0 3-6 7-6M17 9l3 3-3 3"/>',
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
    flag: '<path d="M5.5 21V4h13l-3 4.5 3 4.500h-13"/>',
    note: '<path d="M5 4h14a1 1 0 0 1 1 1v9l-6 6H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM14 20v-6h6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    trash: '<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    undo: '<path d="M8 5 4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11H9"/>',
    redo: '<path d="m16 5 4 4-4 4M20 9H10a5.5 5.5 0 0 0 0 11h5"/>',
    fit: '<path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/>',
    tidy: '<rect x="3" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="4" width="7" height="6" rx="1.5"/><rect x="14" y="14" width="7" height="6" rx="1.5"/><path d="M10 7h4M6.5 10v5a2 2 0 0 0 2 2H14"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
    play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
    download: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M4.5 19.5h15"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
    file: '<path d="M13.5 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5zM13.5 3v5.5H19M9 13h6M9 16.5h4"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4.5l2 2.5H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.1.9-1.1 1.7M12 16.7v.1"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>'
  };

  // `shape` decides the ports; `provides` is the kind of agent slot a block plugs into.
  FS.types = {
    chat: { name: 'Chat message', group: 'Start', shape: 'trigger', hue: 'trigger', icon: 'chat' },
    schedule: { name: 'Schedule', group: 'Start', shape: 'trigger', hue: 'trigger', icon: 'clock' },
    webhook: { name: 'Webhook', group: 'Start', shape: 'trigger', hue: 'trigger', icon: 'bolt' },
    orchestrator: { name: 'Orchestrator', group: 'Agents', shape: 'agent', hue: 'agent', icon: 'network', provides: 'agent', detail: 'Plans and delegates' },
    agent: { name: 'Agent', group: 'Agents', shape: 'agent', hue: 'agent', icon: 'robot', provides: 'agent' },
    model: { name: 'Model', group: 'Attach to an agent', shape: 'sub', hue: 'model', icon: 'chip', provides: 'model' },
    memory: { name: 'Memory', group: 'Attach to an agent', shape: 'sub', hue: 'memory', icon: 'database', provides: 'memory' },
    tool: { name: 'Tool', group: 'Attach to an agent', shape: 'sub', hue: 'tool', icon: 'toolbox', provides: 'tool' },
    knowledge: { name: 'Knowledge', group: 'Attach to an agent', shape: 'sub', hue: 'tool', icon: 'book', provides: 'tool' },
    mcp: { name: 'MCP server', group: 'Attach to an agent', shape: 'sub', hue: 'tool', icon: 'plug', provides: 'tool' },
    router: { name: 'Router', group: 'Flow', shape: 'step', hue: 'logic', icon: 'branch', outputs: ['Option A', 'Option B'] },
    approval: { name: 'Human review', group: 'Flow', shape: 'step', hue: 'logic', icon: 'person', outputs: ['Revise', 'Approve'] },
    merge: { name: 'Merge', group: 'Flow', shape: 'step', hue: 'logic', icon: 'merge' },
    step: { name: 'Step', group: 'Flow', shape: 'step', hue: 'logic', icon: 'code' },
    output: { name: 'Response', group: 'Flow', shape: 'step', hue: 'output', icon: 'flag', terminal: true },
    note: { name: 'Note', group: 'Annotate', shape: 'note', hue: 'memory', icon: 'note' }
  };

  FS.slots = [
    { id: 'model', label: 'Model' },
    { id: 'memory', label: 'Memory' },
    { id: 'tool', label: 'Tools' },
    { id: 'agent', label: 'Agents' }
  ];

  FS.noteColors = ['memory', 'agent', 'tool', 'model', 'logic'];

  // Edges read "source.port>target"; a missing port means "whatever fits".
  FS.templates = [
    {
      name: 'Supervisor team',
      blurb: 'One orchestrator delegating to specialists',
      nodes: [
        ['start', 'chat', 'Research request'],
        ['boss', 'orchestrator', 'Orchestrator', 'Plans, delegates, assembles'],
        ['bossModel', 'model', 'Reasoning model'],
        ['bossMemory', 'memory', 'Shared memory'],
        ['research', 'agent', 'Researcher', 'Finds and cites sources'],
        ['web', 'tool', 'Web search'],
        ['docs', 'knowledge', 'Internal docs'],
        ['analyst', 'agent', 'Analyst', 'Turns findings into numbers'],
        ['sql', 'mcp', 'Warehouse MCP'],
        ['python', 'tool', 'Python sandbox'],
        ['writer', 'agent', 'Writer', 'Drafts the final report'],
        ['fast', 'model', 'Fast model'],
        ['style', 'knowledge', 'Style guide'],
        ['review', 'approval', 'Human review'],
        ['done', 'output', 'Send report']
      ],
      edges: [
        'start>boss', 'boss>bossModel', 'boss>bossMemory',
        'boss.agent>research', 'boss.agent>analyst', 'boss.agent>writer',
        'research>web', 'research>docs', 'analyst>sql', 'analyst>python',
        'writer>fast', 'writer>style',
        'boss.out>review', 'review.o1>boss', 'review.o2>done'
      ],
      note: { text: 'Specialists\nEach one works alone and reports back up', color: 'agent', around: ['research', 'web', 'docs', 'analyst', 'sql', 'python', 'writer', 'fast', 'style'] }
    },
    {
      name: 'Pipeline',
      blurb: 'Agents handing work down a line',
      nodes: [
        ['start', 'schedule', 'Every morning'],
        ['gather', 'agent', 'Collector', 'Pulls overnight news'],
        ['rss', 'tool', 'RSS feeds'],
        ['sum', 'agent', 'Summarizer', 'Condenses to five points'],
        ['m', 'model', 'Fast model'],
        ['edit', 'agent', 'Editor', 'Checks tone and facts'],
        ['m2', 'model', 'Reasoning model'],
        ['k', 'knowledge', 'Style guide'],
        ['done', 'output', 'Post to channel']
      ],
      edges: ['start>gather', 'gather>rss', 'gather.out>sum', 'sum>m', 'sum.out>edit', 'edit>m2', 'edit>k', 'edit>done']
    },
    {
      name: 'Router',
      blurb: 'Triage a request to the right agent',
      nodes: [
        ['start', 'webhook', 'New ticket'],
        ['route', 'router', 'Triage', '', ['Billing', 'Technical', 'Other']],
        ['bill', 'agent', 'Billing agent', 'Refunds and invoices'],
        ['pay', 'mcp', 'Payments MCP'],
        ['tech', 'agent', 'Support agent', 'Diagnoses and fixes'],
        ['kb', 'knowledge', 'Help center'],
        ['logs', 'tool', 'Log search'],
        ['human', 'step', 'Hand to a person'],
        ['join', 'merge', 'Merge'],
        ['done', 'output', 'Reply']
      ],
      edges: ['start>route', 'route.o1>bill', 'route.o2>tech', 'route.o3>human', 'bill>pay', 'tech>kb', 'tech>logs', 'bill>join', 'tech>join', 'human>join', 'join>done']
    }
  ];
})(globalThis);
