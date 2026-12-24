import type { Dict } from './fr';
const s = (n: number) => (n === 1 ? '' : 's');

export const en: Dict = {
  code: 'en', name: 'English', locale: 'en-GB', voice: 'en-GB', decimal: '.',
  tabs: { home: 'Home', routes: 'Routes', progress: 'Progress' },
  close: 'Close', back: 'Back', cancel: 'Cancel', retry: 'Try again', at: 'at',
  home: {
    title: 'Ready for your next run?', profile: 'Profile and settings', refresh: 'Update my location', distances: 'Distances',
    distance: 'How far do you want to run?', other: 'Other distance', more: 'Other', use: 'Use this distance', range: (a, b, u) => `Choose between ${a} and ${b} ${u}.`,
    generate: 'Create my route', start: 'Start a run', last: 'Last run', lastPosition: 'Start from my last known location',
    startTitle: 'Start a run', startText: 'Pick a saved route near you.', startEmpty: 'You have no saved route nearby yet. Create your first loop, then start it with one tap.',
    install: 'Install RUNLOOP', installText: 'In Safari, tap Share, then “Add to Home Screen”.', hideInstall: 'Hide this tip',
  },
  week: { title: 'This week', outings: (n) => `${n} run${s(n)}`, goal: (d) => `goal ${d}`, set: 'Set a goal', edit: 'Weekly goal', done: 'Goal reached', save: 'Save', none: 'No goal', less: 'Less', moreKm: 'More' },
  gps: {
    searching: ['Finding your location…', 'Allow location access if your phone asks.'],
    ok: ['Location found', ''], precise: (m) => `within ${m} m`,
    rough: ['Approximate location', ''], roughText: (m) => `Accurate to ${m} m. Turn on “Precise Location” in Settings.`,
    denied: ['Location not allowed', 'Settings › Apps › Safari › Location: “Allow”, then update.'],
    deniedApp: 'Settings › Privacy & Security › Location Services › Safari Websites: “While Using the App”.',
    deniedOther: 'Allow location for RUNLOOP in your browser settings, then update.',
    unavailable: ['Location not found', 'Move near a window or outside, then update.'],
    insecure: ['Connection not secure', 'GPS only works on an https:// address.'],
  },
  errors: {
    network: ['Streets unavailable', 'The free OpenStreetMap service is not responding. Check your connection and try again in a minute.'],
    'no-loop': ['No route here', 'No street open to runners was found around you. Move closer to a road and try again.'],
    denied: ['Location not allowed', 'RUNLOOP needs your location to draw a loop from where you are. Allow it in Settings, then try again.'],
    unavailable: ['Location not found', 'GPS is not responding. Move near a window or outside, then try again.'],
    insecure: ['Connection not secure', 'GPS only works on an https:// address.'],
    crash: ['The route could not be calculated', 'Try again, or choose a slightly shorter distance.'],
  },
  busy: {
    gps: ['Finding your location', 'This only takes a few seconds.'], map: ['Reading the streets around you', 'The first time can take up to 30 seconds. After that, it is instant.'],
    slow: 'The free service is very busy. Trying again, keep the app open.', loops: ['Comparing loops', 'Quiet streets first, without covering the same ground twice.'],
  },
  toast: {
    badLink: 'This route link cannot be read', noHistory: 'History is unavailable in private browsing', full: 'Phone storage is full: route not saved', short: 'Less than 50 m: run not saved',
    runFull: 'Storage full: export this run as GPX', noDelete: 'Could not delete', unfav: 'Removed from favourites', fav: 'Added to your favourites', gpx: 'GPX file saved', copied: 'Link copied', noShare: 'Sharing is not possible on this device',
  },
  pending: { title: 'Run in progress', text: (d) => `The app closed during your run: ${d} are saved.`, save: 'Finish and save' },
  result: {
    options: 'Suggested routes', option: (i) => `Route ${i}`, shared: 'Shared route', made: 'Your route', time: 'Estimated time', editPace: 'change pace',
    start: 'Start', end: 'Finish', type: 'Type', here: 'My location', sharedPoint: 'Shared point', loop: 'Loop', outBack: 'Out and back',
    off: (d) => `No route of exactly ${d} exists here. This is the closest.`, noLoop: 'The streets here do not form a loop of this length: turn around halfway.',
    stem: (d) => `Your street is a dead end: ${d} to repeat on the way back.`, repeated: (d) => `About ${d} run along a street already used.`,
    go: 'Start my run', again: 'Create another route', saved: 'Route saved', save: 'Save this route', streets: 'Streets used', export: 'Export, share',
    pace: 'Your pace', faster: 'Faster', slower: 'Slower', paceFor: (t, d) => `${t} for ${d}`,
    gpx: 'GPX file', gpxText: 'For a watch or a GPS app (Komoot, WorkOutDoors, OsmAnd…). Exact route.', google: 'Approximate route: Google recalculates between stops.',
    link: 'Route link', linkText: 'It contains your starting point: share it with people you trust.', shareText: (d) => `A ${d} loop`,
  },
  map: { label: 'Route map', offline: 'Map background unavailable. The route itself is still exact.', center: 'Recentre the map' },
  turns: { start: 'Start', straight: 'Go straight on', 'slight-left': 'Keep left', left: 'Turn left', 'slight-right': 'Keep right', right: 'Turn right', uturn: 'Turn around', finish: 'Finish' },
  places: {
    Rue: 'Street', 'Route principale': 'Main road', Route: 'Road', 'Petite route': 'Minor road', 'Voie de desserte': 'Service road', Escaliers: 'Steps', Chemin: 'Track', Sentier: 'Path', 'Voie verte': 'Greenway',
    Trottoir: 'Pavement', 'Passage piéton': 'Crossing', 'Chemin piéton': 'Footpath', 'Zone piétonne': 'Pedestrian area', 'Chemins et voies sans nom': 'Unnamed paths and streets', 'Reviens par le même chemin': 'Go back the same way',
  },
  run: {
    paused: ['Paused', 'Time and distance are stopped.'], denied: ['GPS not allowed', 'Settings › Privacy & Security › Location Services › Safari Websites.'],
    lost: ['GPS signal lost', 'Keep going. The missing distance will be estimated when the signal returns.'], weak: 'Weak GPS', weakStart: 'The timer will start once the signal is good.', weakOn: 'Tracking resumes once the signal is good.',
    wait: 'Searching for GPS…', waitStart: 'The timer will start once you are located.', waitOn: 'Resuming tracking.', off: 'Off route', offText: (d) => `${d} from the purple line. Head back to it.`,
    follow: 'Follow the line', noSteps: 'No directions for a received route.', gap: (t, d) => `GPS lost for ${t}: ${d} estimated.`,
    map: 'Show the map', digits: 'Show large numbers', voiceOn: 'Turn voice on', voiceOff: 'Turn voice off', pocket: 'Pocket mode',
    goal: (d) => `Goal ${d}`, left: 'Left', progress: 'Progress along the route', covered: (u) => `${u} covered`, clock: 'time', pace: 'pace', average: 'average',
    noLock: 'Do not lock your iPhone, GPS would stop. Set Display & Brightness › Auto-Lock to “Never” while you run.',
    resume: 'Resume', pause: 'Pause', finish: 'Finish', askFinish: 'Finish this run?', askText: (d, t) => `${d} in ${t}. Your run will be saved.`, askShort: 'Less than 50 m covered: this run will not be saved.', goOn: 'Keep running',
    pocketOk: 'GPS on. Do not press the side button.', pocketBad: 'Screen not kept on: set Auto-Lock to “Never”.', unlock: 'Hold to unlock',
  },
  say: {
    go: 'Let’s go!', resume: 'Resuming.', pause: 'Paused.', voice: 'Voice on', off: 'You have left the route. Check the map.', back: 'You are back on the route.',
    done: (d, mi) => `Loop complete. ${d} ${mi ? 'miles' : 'kilometres'}. Well done!`, ahead: (n, mi, turn) => `In ${n} ${mi ? 'feet' : 'metres'}, ${turn}`,
    split: (n, mi, min, sec) => `${n} ${mi ? 'mile' : 'kilometre'}${s(n)}. Average pace, ${min} minute${s(min)}${sec ? ` ${sec}` : ''}.`,
  },
  recap: {
    fresh: 'Run saved', time: 'Time', paused: (t) => `+ ${t} paused`, avgPace: 'Average pace', avgSpeed: 'Average speed', best: 'Best pace', over: (m) => `over ${m} m`, tooShort: 'run too short',
    target: (d) => `Goal ${d}`, done: 'Loop complete', early: 'Stopped early', estimated: (d) => `Includes ${d} estimated while GPS was lost (dotted line).`, again: 'Run this route again', splits: (u) => `Time per ${u}`, gpx: 'Export as GPX', gpxName: 'RUNLOOP run',
  },
  library: {
    title: 'My routes', all: 'Created', fav: 'Favourites', emptyAll: 'The routes you create will appear here.', emptyFav: 'Tap the star on a route to keep it here.', generate: 'Create a route',
    open: (d) => `View the ${d} route`, ran: (n) => (n === 1 ? 'Run once' : `Run ${n} times`), received: 'Received', never: 'Not run yet', run: 'Run this route', unfav: 'Remove from favourites', addFav: 'Add to favourites', remove: 'Delete',
    ask: 'Delete?', gone: (what) => `${what} will be permanently deleted from this phone.`, theRoute: (d) => `The ${d} route`, keep: 'Keep',
  },
  progress: { title: 'My progress', runs: 'My runs', total: 'All time', count: (n) => `run${s(n)}`, time: 'running', empty: 'Your runs are saved here automatically, with their track and statistics.', open: (d) => `View the ${d} run`, theRun: (d) => `The ${d} run, its track and statistics` },
  profile: {
    title: 'Profile', language: 'Language', units: 'Units', km: 'Kilometres', mi: 'Miles', pace: 'Pace used for estimated times', voice: 'Voice announcements', voiceText: 'Turns, leaving the route, and time at each split.', on: 'On', off: 'Off',
    data: 'Your data', dataText: 'Your routes and runs stay on this phone, with no account and no online copy. Deleting the app erases them: export the runs you care about as GPX.', map: 'Maps and streets', mapText: '© OpenStreetMap contributors. Maps can contain mistakes: stay alert near traffic.', version: (v) => `RUNLOOP ${v}`,
  },
};
