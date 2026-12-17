import type {
  ChangeDirection,
  CivilTimeDecisionUnavailableReason,
  DaylightSavingStatus,
  CivilTimeReportPhase,
  LocalDateTime,
} from '@daylight-saviour/domain';

export interface HourCycleContext {
  readonly homeTimeZone: string;
  readonly uses24hourClock: boolean;
}

export interface SecondaryCopyInput {
  readonly event: { readonly direction: ChangeDirection } | null;
  // Counts app openings from a starting point of the app's choosing.
  readonly opening: number;
  readonly phase: CivilTimeReportPhase;
  readonly status: DaylightSavingStatus;
  readonly zoneId: string;
}

const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function twoDigits(value: number) {
  return value.toString().padStart(2, '0');
}

function formatTime(local: LocalDateTime, context: HourCycleContext) {
  if (context.uses24hourClock) {
    return `${twoDigits(local.hour)}:${twoDigits(local.minute)}`;
  }

  const period = local.hour >= 12 ? 'pm' : 'am';
  const hour = local.hour % 12 || 12;
  return `${hour}:${twoDigits(local.minute)} ${period}`;
}

function formatDate(local: LocalDateTime) {
  return `${local.day} ${months[local.month - 1]} ${local.year}`;
}

function formatOffset(offsetSeconds: number) {
  const sign = offsetSeconds >= 0 ? '+' : '-';
  const absoluteMinutes = Math.abs(offsetSeconds) / 60;
  const hours = Math.floor(absoluteMinutes / 60);
  const minutes = absoluteMinutes % 60;
  return `UTC${sign}${twoDigits(hours)}:${twoDigits(minutes)}`;
}

function plural(value: number, unit: string) {
  return `${value} ${unit}${value === 1 ? '' : 's'}`;
}

function formatAbsoluteDuration(totalSeconds: number) {
  let remaining = Math.floor(Math.abs(totalSeconds));
  if (remaining < 1) return 'now';

  const parts: string[] = [];
  for (const [unit, size] of [
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
    ['second', 1],
  ] as const) {
    const value = Math.floor(remaining / size);
    remaining %= size;
    if (value > 0) parts.push(plural(value, unit));
    if (parts.length === 2) break;
  }
  return parts.join(', ');
}

function formatOffsetAmount(offsetDeltaSeconds: number) {
  const absoluteMinutes = Math.abs(offsetDeltaSeconds) / 60;
  return absoluteMinutes % 60 === 0
    ? plural(absoluteMinutes / 60, 'hour')
    : plural(absoluteMinutes, 'minute');
}

interface SecondaryVariants {
  readonly lines: readonly string[];
  // Lines that say the clocks move by an hour. Lord Howe Island moves its
  // clocks 30 minutes, so it never sees them.
  readonly wholeHourLines: readonly string[];
}

function variants(
  lines: string[],
  wholeHourLines: string[] = [],
): SecondaryVariants {
  return Object.freeze({
    lines: Object.freeze(lines),
    wholeHourLines: Object.freeze(wholeHourLines),
  });
}

const daylightSavingVariants = variants(
  [
    'Daylight saving is on. No daylight has actually been saved.',
    'Daylight saving is on. Somewhere, a sundial is quietly being right.',
    'Daylight saving is on. The car clock is now wrong until someone finds the manual.',
    'Daylight saving is on. Humanity continues its bold experiment in lying to clocks.',
    'Daylight saving is on. The clock is going along with it, for now.',
    'Daylight saving is on. The amount of daylight remains exactly what it was.',
    'Daylight saving is on. The oven clock is holding out, as a matter of principle.',
    'Daylight saving is on. The universe, for its part, has not noticed.',
    'Daylight saving is on. It is the same day, worn slightly to the left.',
    "Daylight saving is on. The savings have yet to appear in anyone's account.",
    'Daylight saving is on. The dog has been briefed and remains unconvinced.',
    'Daylight saving is on. The clocks are pretending. Please play along.',
    'Daylight saving is on. The Earth continues to spin at the usual rate.',
    'Daylight saving is on. Nobody has found where the saved daylight is kept.',
    'Daylight saving is on. The microwave has not been told and is happier for it.',
    'Daylight saving is on. The clock is ahead of itself and knows it.',
    'Daylight saving is on. The sun rises when it likes. It always has.',
    'Daylight saving is on. The blanket was cut at one end and sewn onto the other.',
    'Daylight saving is on. The cat was never on any clock to begin with.',
    'Daylight saving is on. The clock has stopped asking why.',
    'Daylight saving is on. The sun has not been told which clock to follow.',
    'Daylight saving is on. We changed the numbers and called it sunshine.',
    'Daylight saving is on. The wall clock in the spare room objects in silence.',
    'Daylight saving is on. The clock is correct. The clock is also embarrassed.',
    'Daylight saving is on. The tide has ignored the change entirely.',
    'Daylight saving is on. The clocks moved. The daylight stayed where it was.',
    'Daylight saving is on. The rooster is still using the old system.',
    'Daylight saving is on. The clock is doing its best with what it was told.',
    'Daylight saving is on. The stars remain unaffected. Enquiries were made.',
    'Daylight saving is on. Time has been rearranged, not improved.',
    "Daylight saving is on. Your phone changed itself. It didn't ask either.",
    'Daylight saving is on. Please do not ask the clock how it feels.',
    'Daylight saving is on. The shadows have not been updated.',
    'Daylight saving is on. A committee moved the clocks. The sun abstained.',
    'Daylight saving is on. Every clock in the house now has its own opinion.',
    'Daylight saving is on. The clock was told this is temporary. It has heard that before.',
    'Daylight saving is on. Daylight itself could not be reached for comment.',
    'Daylight saving is on. The day is as long as the planet says, not the clock.',
    'Daylight saving is on. The chooks have declined to take part.',
    'Daylight saving is on. The clocks agreed to it. The clocks had no choice.',
    'Daylight saving is on. The sun now peaks after midday. It was not asked.',
    'Daylight saving is on. Evenings are brighter. Mornings are paying for it.',
    'Daylight saving is on. The bedside clock is still loyal to the old time.',
    'Daylight saving is on. The clocks are in costume until further notice.',
    'Daylight saving is on. This is a clock arrangement. The sky is not involved.',
    'Daylight saving is on. The idea is over a century old and still on trial.',
    'Daylight saving is on. The moon is keeping the original timetable.',
    'Daylight saving is on. Morning has been moved without its consent.',
    'Daylight saving is on. The watch you never wear is wrong in a new way.',
    'Daylight saving is on. The sun sets when it pleases and declines to comment.',
    'Daylight saving is on. Reality is unchanged. Only the labels moved.',
    'Daylight saving is on. The clock in the hallway heard and chose not to act.',
    'Daylight saving is on. The garden has not adjusted its plans.',
    'Daylight saving is on. It will be explained to you again next year.',
    'Daylight saving is on. The curtains are fading at the usual rate.',
    'Daylight saving is on. The clock says so, and the clock is under instruction.',
    'Daylight saving is on. Somewhere, a grandfather clock is being stubborn about it.',
    'Daylight saving is on. The clouds were not informed and would not have cared.',
    'Daylight saving is on. Sunrise is late by the clock and on time by the sun.',
    'Daylight saving is on. The baby is still on the old schedule.',
    "Daylight saving is on. Light is arriving on the sun's schedule, as usual.",
    'Daylight saving is on. The daylight is being saved for what, nobody has said.',
    'Daylight saving is on. The cows are milking to the old timetable.',
    'Daylight saving is on. The sundial in the garden is a conscientious objector.',
    'Daylight saving is on. The time shown is correct, by decree.',
    'Daylight saving is on. Time is the same length. It just starts in a different spot.',
    'Daylight saving is on. The birds start when they start.',
    'Daylight saving is on. The stove clock could be fixed in seconds and will not be.',
  ],
  [
    'Clocks are an hour ahead. The sun was not consulted and has not changed its plans.',
    'Daylight saving is on. The clock is an hour ahead and would rather not discuss it.',
    'Clocks are an hour ahead. That hour is on loan. Nobody remembers lending it.',
    'Clocks are an hour ahead. Ahead of what, exactly, is a fair question.',
    'Clocks are an hour ahead. The oven is an hour behind. Together they average out.',
    'Clocks are an hour ahead. The hour itself was not asked.',
    'Clocks are an hour ahead. One hour is missing. It is believed to be safe.',
    'Clocks are an hour ahead. Nothing has arrived an hour sooner as a result.',
    'Daylight saving is on. One hour is away until further notice.',
    'Daylight saving is on. The borrowed hour is not earning interest.',
    'Clocks are an hour ahead. An hour of morning has been relabelled as evening.',
    'Clocks are an hour ahead. The sundial is holding the line.',
    'Clocks are an hour ahead. Somewhere, an hour is wondering what it did wrong.',
    'Clocks are an hour ahead. The hour will be returned in roughly the same condition.',
    'Clocks are an hour ahead. We are all agreeing to this together, for some reason.',
    'Clocks are an hour ahead. It is later than the sun thinks.',
    'Clocks are an hour ahead. The car is an hour behind and intends to stay there.',
    'Daylight saving is on. An hour was moved out of the morning. The morning noticed.',
    'Clocks are an hour ahead. The future, but only slightly, and only on the clock.',
    'Daylight saving is on. Every clock is an hour ahead, except the one on the oven.',
    'Clocks are an hour ahead. The sun remains exactly where it was.',
  ],
);

const standardTimeVariants = variants(
  [
    'Standard time applies. This is the time. The other one is a hobby.',
    'Standard time applies. The clock is finally allowed to be itself.',
    'Standard time applies. Noon is, give or take, where the sun left it.',
    'Standard time applies. The oven clock is right again, through no effort of its own.',
    'Standard time applies. No daylight is being saved. None was last time either.',
    'Standard time applies. The clocks are telling the truth, more or less.',
    'Standard time applies. The kettle takes as long as ever.',
    'Standard time applies. This is the clock in its natural habitat.',
    'Standard time applies. The car clock is correct again. It never doubted itself.',
    'Standard time applies. Enjoy it. Someone is already planning to move the clocks.',
    'Standard time applies. The microwave feels vindicated.',
    'Standard time applies. The sun was not consulted this time either.',
    'Standard time applies. Nothing has been borrowed. Nothing is owed.',
    'Standard time applies. Time as originally intended, within reason.',
    'Standard time applies. The clocks are plain, unseasoned and correct.',
    'Standard time applies. The dog never agreed to the other one.',
    'Standard time applies. The clock has nothing to hide.',
    'Standard time applies. The chooks never left it.',
    'Standard time applies. The clock is relaxed. Do not mention what comes next.',
    'Standard time applies. The clock is wearing its own clothes again.',
    "Standard time applies. It's the factory setting for a reason.",
    'Standard time applies. The universe has gone back to not noticing us.',
    'Standard time applies. Every clock in the house agrees, briefly.',
    'Standard time applies. The wall clock in the spare room was right all along.',
    'Standard time applies. A rare outbreak of leaving things alone.',
    'Standard time applies. The stubborn clocks have won this round.',
    'Standard time applies. No hours were harmed in the making of this time.',
    'Standard time applies. The clocks are resting between performances.',
    'Standard time applies. Shadows and clocks are in broad agreement.',
    'Standard time applies. This is what the clock does when left alone.',
    'Standard time applies. The daylight has been released back into the wild.',
    'Standard time applies. The experiment is paused. Results remain inconclusive.',
    'Standard time applies. The clock has put the costume away.',
    'Standard time applies. The planet is turning at the standard rate too.',
    'Standard time applies. Midday is close to the middle of the day. Radical.',
    'Standard time applies. The sky has offered no opinion either way.',
    'Standard time applies. The birds had it right the whole time.',
    'Standard time applies. The clock is content. It will not last.',
    'Standard time applies. The clock asks that you remember it like this.',
    'Standard time applies. Your phone is not planning anything. Yet.',
    'Standard time applies. The oven and the phone agree. Savour it.',
    'Standard time applies. Greenwich would recognise it, with some arithmetic.',
    'Standard time applies. It is ordinary time, and ordinary is underrated.',
    'Standard time applies. Nothing clever is being done to the clocks.',
    'Standard time applies. The clocks are unsupervised and behaving well.',
    'Standard time applies. Time is passing at one second per second.',
    'Standard time applies. The blanket is back to its original length.',
    'Standard time applies. The grandfather clock says it told you so.',
    'Standard time applies. The cat remains unbothered, as before.',
    'Standard time applies. The sundial would like its apology now.',
    'Standard time applies. A good, honest time with no moving parts.',
    'Standard time applies. The clock has been returned to its upright position.',
    'Standard time applies. The sun rises without anyone adjusting it.',
    'Standard time applies. This is the control group.',
    'Standard time applies. The kitchen timer was never involved.',
    'Standard time applies. Nothing to see here, which is the point.',
    'Standard time applies. The stars were on it the whole time.',
    'Standard time applies. Time, the way the planet makes it.',
    'Standard time applies. The clock is being honest. It finds this restful.',
    'Standard time applies. Calm has broken out among the clocks.',
    'Standard time applies. The daylight is unsaved and seems fine.',
    'Standard time applies. Nobody has to remember anything.',
    'Standard time applies. The wind sees no reason to change it.',
    'Standard time applies. The time is the time. No tricks.',
    'Standard time applies. The clock is taking this chance to recover.',
    'Standard time applies. Sunrise and the alarm clock are on better terms.',
    'Standard time applies. The clock you never changed is having its moment.',
    'Standard time applies. The clocks are off duty from pretending.',
    'Standard time applies. The clock and the rooster have settled their differences.',
    'Standard time applies. All twenty-four hours are present and accounted for.',
    'Standard time applies. The tide never changed and feels no need to gloat.',
    'Standard time applies. The original and, some say, the best.',
  ],
  [
    'Standard time applies. The missing hour is back from wherever hours go.',
    'Standard time applies. Every hour is back in its original position.',
    'Standard time applies. The hour that went missing has not said where it was.',
    'Standard time applies. No hour is on loan. Count them if you like.',
    'Standard time applies. The clocks are not an hour ahead of anything.',
    'Standard time applies. An hour ahead is a place the clocks no longer need to be.',
    'Standard time applies. The stolen hour has been recovered. No arrests were made.',
    'Standard time applies. Nobody is an hour ahead of themselves.',
    'Standard time applies. The clocks owe nobody an hour.',
    'Standard time applies. That hour of evening light is a morning hour again.',
    'Standard time applies. The loaned hour is home and has unpacked.',
    'Standard time applies. The car clock waited out the hour and was proven right.',
  ],
);

const noEventVariants = variants([
  'No clock change is scheduled. The hours here are free-range.',
  'No clock change is scheduled. The clock would like that in writing.',
  'No clock change is scheduled. Time will simply pass, as it did for millennia.',
  'No clock change is scheduled. The chooks may carry on as they were.',
  'No clock change is scheduled. The clocks have been spared. No reason was given.',
  'No clock change is scheduled. The oven clock is safe.',
  'No clock change is scheduled. Nothing will happen, right on time.',
  'No clock change is scheduled. The sun and the clock can keep ignoring each other.',
  'No clock change is scheduled. Please enjoy this uninterrupted time.',
  'No clock change is scheduled. The clock is free to make its own plans.',
  'No clock change is scheduled. The car clock can stand down.',
  'No clock change is scheduled. Time is being left to get on with it.',
  'No clock change is scheduled. The clock is thrilled, in its quiet way.',
  'No clock change is scheduled. The microwave will remain correct by accident.',
  'No clock change is scheduled. Your phone has nothing to do behind your back.',
  'No clock change is scheduled. The universe carries on, relieved.',
  "No clock change is scheduled. The dog's dinner is not under threat.",
  'No clock change is scheduled. The sundial sends its regards.',
  'No clock change is scheduled. This app has very little to do. It is at peace.',
  'No clock change is scheduled. Checking again will not hurry one along.',
  'No clock change is scheduled. Every hour will occur once, in order.',
  'No clock change is scheduled. No hour will be skipped, repeated or misplaced.',
  'No clock change is scheduled. The daylight is fending for itself.',
  'No clock change is scheduled. The daylight has nowhere it needs to be.',
  'No clock change is scheduled. The clocks are not going anywhere.',
  'No clock change is scheduled. The clock has checked twice and is cautiously pleased.',
  'No clock change is scheduled. Every day gets all twenty-four of its hours.',
  'No clock change is scheduled. A small victory for leaving things alone.',
  'No clock change is scheduled. The time is simply the time.',
  'No clock change is scheduled. The tide and the sun had nothing planned either.',
  'No clock change is scheduled. The rooster continues without correction.',
  'No clock change is scheduled. The cat expected nothing less.',
  'No clock change is scheduled. The clock can finally unclench.',
  "No clock change is scheduled. There is nothing to remember. You're doing it right.",
  'No clock change is scheduled. Somewhere, someone is resetting an oven. Not you.',
  'No clock change is scheduled. The grandfather clock may rest easy.',
  'No clock change is scheduled. The watch you never wear will stay right.',
  'No clock change is scheduled. The clocks have been left to their own devices.',
  'No clock change is scheduled. Time is continuous. Novel, we know.',
  'No clock change is scheduled. The minutes are following each other nicely.',
  'No clock change is scheduled. Midnight will arrive once per night.',
  "No clock change is scheduled. The clock's diary is gloriously empty.",
  'No clock change is scheduled. The birds were never going to change anyway.',
  'No clock change is scheduled. The moon had no plans to take part.',
  'No clock change is scheduled. Sunrise and sunset are a matter for the planet.',
  'No clock change is scheduled. The planet is handling the daylight itself.',
  'No clock change is scheduled. Daylight will be supplied by the sun, as is traditional.',
  'No clock change is scheduled. The stove, the car and the phone can all relax.',
  'No clock change is scheduled. The clock on the wall can stay on the wall.',
  'No clock change is scheduled. No ladder is required.',
  'No clock change is scheduled. The instruction manual can stay lost.',
  'No clock change is scheduled. The clock regards this as the correct amount of change.',
  'No clock change is scheduled. The clocks remain unbothered, and so may you.',
  'No clock change is scheduled. A reminder would have nothing to say.',
  'No clock change is scheduled. Time marches on, in a straight line for once.',
  'No clock change is scheduled. The hours are staying exactly where they were put.',
  'No clock change is scheduled. No hour is in any danger.',
  'No clock change is scheduled. The clock has nothing to dread.',
  'No clock change is scheduled. The clock thanks you for your concern.',
  'No clock change is scheduled. The clock hands may keep to their usual route.',
  'No clock change is scheduled. The cows have been informed and kept chewing.',
  'No clock change is scheduled. This is the whole announcement.',
  'No clock change is scheduled. We looked. Thoroughly. Twice.',
  'No clock change is scheduled. The clocks continue, unassisted and correct.',
  'No clock change is scheduled. Nothing will be gained, and nothing will be lost.',
  'No clock change is scheduled. The time you had is the time you get.',
  'No clock change is scheduled. The second hand goes round. That is all the movement.',
  'No clock change is scheduled. The calendar and the clock have nothing to argue about.',
  'No clock change is scheduled. Somewhere, a committee is disappointed.',
  'No clock change is scheduled. The clock has been left alone, as requested.',
  'No clock change is scheduled. Boring, in the best possible way.',
  'No clock change is scheduled. Time continues at the usual speed.',
  'No clock change is scheduled. The sun does the lighting. The clock does the counting.',
  "No clock change is scheduled. Dawn will turn up when it's ready.",
  'No clock change is scheduled. The weathervane is not waiting for one either.',
  'No clock change is scheduled. The clock would do a little dance if it had legs.',
  'No clock change is scheduled. Nothing to wind, reset or argue about.',
  'No clock change is scheduled. The shadows need not learn a new timetable.',
  'No clock change is scheduled. The clock is not bracing for anything.',
  'No clock change is scheduled. The stars would not have joined in anyway.',
  'No clock change is scheduled. The clock will keep doing the one thing it is good at.',
  'No clock change is scheduled. Nobody will ask you what the time really is.',
]);

const regionalVariants = Object.freeze({
  antarctic: Object.freeze([
    'This far south, the sun keeps odd hours. The clock just counts.',
    'The clock is set for the far south. The penguins have never asked the time.',
    'Far-southern time applies. The wind has never kept to a schedule.',
    'The clock works this far south. The daylight does whatever it wants.',
    'Far-southern clocks keep the time. The weather makes every other decision.',
    'The far south keeps clock time. The seals keep seal time.',
    'The clock is right this far south. The Southern Ocean was not asked.',
    'Time is kept this far south too. The penguins are unimpressed, as with most things.',
    "The clock this far south is accurate. The sun's attendance is patchy.",
    'Far-southern time applies. The cold does not observe any time zone.',
    'The far south has clocks too. The aurora does not consult them.',
  ]),
  indianOcean: Object.freeze([
    'Indian Ocean island time applies. The tide keeps its own, older schedule.',
    'The clock is set for the Indian Ocean. The ocean has not noticed.',
    'Island time applies. The crabs keep no appointments.',
    'Indian Ocean time applies. The mainland is a long way off and can keep its opinions.',
    'Island time applies. The clock is correct and the reef is unaware.',
    'The clock is right for the island. The tide comes in when it likes.',
    'Indian Ocean time applies. The fish were never told there was a clock.',
    'Island time applies. The sun rises out of the sea on its own authority.',
    'Island time applies. The coconuts fall on no particular schedule.',
    'Indian Ocean time applies. The seabirds are running their own timetable.',
    "Island time applies. The clock does the counting so the ocean doesn't have to.",
  ]),
  lordHowe: Object.freeze([
    'Lord Howe Island changes by 30 minutes. Daylight saving, but only half meant.',
    'Lord Howe Island moves its clocks half an hour. A compromise with the sun.',
    'Lord Howe Island changes by 30 minutes. Enough to notice, not enough to argue.',
    'Lord Howe Island shifts by half an hour. The tide has never shifted for anyone.',
    'Lord Howe Island moves 30 minutes, not sixty. The clocks appreciate the restraint.',
    'Lord Howe Island changes by half an hour. The sun, as ever, changes by nothing.',
    'Lord Howe Island moves its clocks 30 minutes. A forgotten oven is only half wrong.',
    'Lord Howe Island shifts by 30 minutes. The sun was half consulted.',
    'Lord Howe Island changes by 30 minutes. Half a fib is, arguably, an improvement.',
    'Lord Howe Island changes by 30 minutes. The island itself stays where it is.',
    "Lord Howe Island shifts half an hour. The dog's dinner is only slightly confusing.",
  ]),
  mainland: Object.freeze([
    'Clock rules mostly stop at the state border. The sun has never checked for one.',
    'Australia sets its clocks state by state. The sun treats it as one large place.',
    'Each state and territory picks its own clock rules. The continent puts up with it.',
    'Daylight saving is decided state by state. The daylight crosses borders freely.',
    'Australia has no single clock rule. The clocks have learned not to compare notes.',
    'Clock rules differ across Australia. A long enough drive changes the time twice.',
    'Australian states set their own clocks. The magpies fly straight through the lot.',
    'The time in Australia depends on which state you ask. The sun gives one answer.',
    'Australian states disagree about daylight saving. The clocks stay out of it.',
    'Australia keeps several times at once. None of them match the oven.',
    'Clock rules change at some Australian borders. Time it right and lunch happens twice.',
  ]),
  // Norfolk Island is the only supported Pacific zone, so these lines name it.
  pacific: Object.freeze([
    'Norfolk Island time applies. The pines were here before the clocks, and it shows.',
    'Norfolk Island time applies. The Pacific has not adjusted anything.',
    'Norfolk Island time applies. The mainland is a long way off, and so are its clocks.',
    'The clock is set for Norfolk Island. The ocean makes its own arrangements.',
    'Norfolk Island keeps its own time. The tide never asked what it was.',
    'Norfolk Island time applies. The sun gets here before it reaches the mainland.',
    'Norfolk Island time applies. The seabirds keep to a different roster.',
    'Norfolk Island time applies. The clock is correct. The pines are unmoved.',
    'Norfolk Island time applies. The cows have right of way and are in no hurry.',
    'Norfolk Island keeps its own clock. The date line is close, but not that close.',
    'Norfolk Island time applies. The ocean on every side keeps no schedule at all.',
  ]),
});

const eventVariants = Object.freeze({
  aftermath: Object.freeze({
    'Backward Change': variants(
      [
        'Clocks went back. The oven clock is right again and insufferable about it.',
        'Clocks went back. The clock is itself again and a little emotional.',
        'Daylight saving has ended. The daylight came through it without a scratch.',
        'Clocks went back. The car clock was right to wait.',
        'Clocks went back. Your phone handled it. The microwave was already there.',
        'Clocks went back. The dog is now early for everything.',
        'Daylight saving has ended. The sundial accepts your apology.',
        'Clocks went back. The sun did not notice this one either.',
        'Daylight saving has ended. Nobody has reported what was saved.',
        'Clocks went back. The clocks have stopped pretending. It suits them.',
        'Clocks went back. The stubborn clocks are having their moment.',
        'Daylight saving has ended. Mornings have their light back, no questions asked.',
        'Clocks went back. The chooks did not notice anything had been wrong.',
      ],
      [
        'Clocks went back. The hour has been returned, slightly used.',
        'Clocks went back. One hour happened twice. Nobody is sure which one counted.',
        'Clocks went back. The borrowed hour is home. It does not want to talk about it.',
        'Clocks went back. You were given an hour. Do not ask where it has been.',
        'Clocks went back. The hour came back. It looks the same, more or less.',
        'Clocks went back. One hour ran twice. The second showing was much the same.',
        'Clocks went back. The missing hour has been found, right where it was left.',
      ],
    ),
    'Forward Change': variants(
      [
        'Clocks went forward. The dog still wants dinner at the old time.',
        'Clocks went forward. The oven clock did not.',
        'Clocks went forward. The sun did not. Somebody should tell it.',
        'Clocks went forward. The clock is fine. It just needs a minute.',
        'Clocks went forward. Your phone did it by itself and wants no thanks.',
        'Clocks went forward. The car clock begins its long wait.',
        'Daylight saving has started. The daylight is the same. The clock is different.',
        'Clocks went forward. The clock on the wall is still waiting for the ladder.',
        'Daylight saving has started. The sundial is not speaking to anyone.',
        'Clocks went forward. The chooks were not consulted and did not move.',
        'Daylight saving has started. The saving part will be along any moment.',
        'Clocks went forward. The clock has done what was asked and feels strange.',
        'Clocks went forward. Half the clocks in the house have yet to hear.',
        'Daylight saving has started. The universe continues to not care.',
      ],
      [
        'Clocks went forward. One hour did not happen. Please do not go looking for it.',
        'Clocks went forward. An hour is gone. It will be back when the clocks are.',
        'Clocks went forward. The missing hour left no forwarding address.',
        'Clocks went forward. One hour was skipped. It is said to be taking it well.',
        'Clocks went forward. The oven is now an hour behind and proud of it.',
        'Clocks went forward. An hour of morning light now works evenings.',
        'Clocks went forward. Somewhere, a skipped hour is wondering what happened.',
        'Clocks went forward. You did not lose an hour. It was taken.',
      ],
    ),
  }),
  approaching: Object.freeze({
    'Backward Change': variants(
      [
        'Clocks go back soon. Your phone will handle it. The microwave will need a word.',
        'Clocks go back soon. The clock is trying not to look too pleased.',
        'Daylight saving ends soon. The sun will not notice that either.',
        'Clocks go back soon. The oven clock is about to be right again by doing nothing.',
        "Clocks go back soon. The car clock's patience is about to pay off.",
        'Daylight saving ends soon. Whatever daylight was saved, nobody can find it.',
        'Clocks go back soon. The sundial is preparing to accept apologies.',
        'Daylight saving ends soon. The experiment will resume next time, unchanged.',
        'Clocks go back soon. The clock can almost be itself again.',
        'Clocks go back soon. The dog has heard rumours about dinner.',
        'Daylight saving ends soon. The clocks will stop pretending shortly.',
        'Clocks go back soon. The stubborn clocks are about to be proven right.',
        'Daylight saving ends soon. The mornings are getting their light back.',
      ],
      [
        'Clocks go back soon. The borrowed hour is on its way home.',
        'Clocks go back soon. One hour is rehearsing for a second performance.',
        'Clocks go back soon. An hour is coming back. Nobody knows where it has been.',
        'Clocks go back soon. You will be handed an hour. Check it for damage.',
        'Daylight saving ends soon. The hour that was taken will be quietly put back.',
        'Clocks go back soon. One hour will happen twice. Start planning the second one.',
        'Clocks go back soon. The loaned hour is due back, with no interest paid.',
      ],
    ),
    'Forward Change': variants(
      [
        'Clocks go forward soon. The clock has seen the calendar and gone quiet.',
        'Clocks go forward soon. The sun has made no changes to its schedule.',
        'Clocks go forward soon. The oven clock is already planning to ignore it.',
        'Clocks go forward soon. Your phone will do it without asking. The car will not.',
        'Clocks go forward soon. The clock asks that you not make a fuss.',
        'Daylight saving starts soon. No extra daylight has been ordered.',
        'Daylight saving starts soon. The daylight will be the same. The numbers will not.',
        'Clocks go forward soon. The dog has not been told. Nobody wants to tell the dog.',
        'Daylight saving starts soon. The sundial has said it will not be taking part.',
        'Clocks go forward soon. The chooks are not changing a thing.',
        "Clocks go forward soon. There is still time to pretend it isn't happening.",
        'Clocks go forward soon. The clock is practising its brave face.',
        'Daylight saving starts soon. The universe has been notified and did not reply.',
        'Clocks go forward soon. Somewhere, a committee is very pleased with itself.',
      ],
      [
        'Clocks go forward soon. An hour will be taken and you will be told it is a gift.',
        'Clocks go forward soon. One hour has been asked to pack its things.',
        'Clocks go forward soon. One hour will not be happening. It has been informed.',
        'Clocks go forward soon. An hour is about to go missing, on purpose.',
        'Clocks go forward soon. Say goodbye to an hour. You will get it back, eventually.',
        'Daylight saving starts soon. An hour of morning is being reassigned to the evening.',
        'Clocks go forward soon. One hour is living on borrowed time.',
      ],
    ),
  }),
  'reminder-day': Object.freeze({
    'Backward Change': variants(
      [
        'Clocks go back within 24 hours. The clock is trying to stay calm about it.',
        'Clocks go back within 24 hours. The oven clock is about to be right. Do not touch it.',
        'Clocks go back within 24 hours. Your phone will do it. The microwave will not.',
        'Daylight saving ends within 24 hours. The sun was never part of it.',
        'Clocks go back within 24 hours. The car clock is nearly through its ordeal.',
        'Clocks go back within 24 hours. The clock wants no fuss and one small cheer.',
        'Daylight saving ends within 24 hours. The saved daylight will not be handed out.',
        'Clocks go back within 24 hours. The dog will expect dinner at the wrong time anyway.',
        'Clocks go back within 24 hours. The sundial has cleared its schedule.',
        'Clocks go back within 24 hours. The clocks get to stop pretending.',
        'Daylight saving ends within 24 hours. No results will be published.',
        'Clocks go back within 24 hours. The clock on the wall wants the ladder back.',
      ],
      [
        'Clocks go back within 24 hours. One hour will happen twice. Use the second one wisely.',
        'Clocks go back within 24 hours. An hour is about to have a second go.',
        'Clocks go back within 24 hours. A free hour is coming. Terms and conditions apply.',
        'Clocks go back within 24 hours. One hour will repeat. It had more to say.',
        'Clocks go back within 24 hours. The returned hour may show signs of wear.',
        'Clocks go back within 24 hours. One day is about to run an hour long.',
        'Clocks go back within 24 hours. The same hour, twice. It knows the way by now.',
      ],
    ),
    'Forward Change': variants(
      [
        'Clocks go forward within 24 hours. The clock has asked us to act surprised.',
        'Clocks go forward within 24 hours. The oven clock is ready to be wrong.',
        'Clocks go forward within 24 hours. Your phone will handle it. Trust the phone.',
        'Clocks go forward within 24 hours. The sun will turn up as normal, unaware.',
        'Clocks go forward within 24 hours. The clock is taking deep breaths.',
        'Daylight saving starts within 24 hours. No daylight has arrived early to help.',
        'Clocks go forward within 24 hours. The dog will not be observing the change.',
        'Clocks go forward within 24 hours. The car clock is about to begin its long protest.',
        'Clocks go forward within 24 hours. The clock on the wall is waiting for a ladder.',
        'Daylight saving starts within 24 hours. The sundial is unavailable for comment.',
        'Clocks go forward within 24 hours. The clock has never liked this part.',
        'Clocks go forward within 24 hours. Brace the microwave.',
        'Clocks go forward within 24 hours. It is too late to lodge an objection.',
        'Daylight saving starts within 24 hours. The stars have been advised and shrugged.',
      ],
      [
        'Clocks go forward within 24 hours. One hour will be skipped. It had a good run.',
        'Clocks go forward within 24 hours. An hour is about to not happen.',
        'Clocks go forward within 24 hours. One hour has been cancelled. No refunds.',
        'Clocks go forward within 24 hours. One day is about to be an hour short.',
        'Clocks go forward within 24 hours. One hour is leaving. Do not wait up for it.',
        'Clocks go forward within 24 hours. The skipped hour will not be missed by the clock.',
        'Clocks go forward within 24 hours. Soon an hour will go from future to never.',
      ],
    ),
  }),
  'reminder-week': Object.freeze({
    'Backward Change': variants(
      [
        'Clocks go back within a week. The clock is counting the days, naturally.',
        'Clocks go back within a week. The oven clock has nearly waited it out.',
        'Daylight saving ends within a week. The daylight never knew it was being saved.',
        'Clocks go back within a week. The car clock is days away from being right.',
        'Clocks go back within a week. Your phone has it covered. The stove does not.',
        'Clocks go back within a week. The clock is allowed to look forward to it.',
        'Daylight saving ends within a week. The sundial is practising looking modest.',
        'Clocks go back within a week. The dog senses a change in dinner.',
        'Daylight saving ends within a week. Nobody has measured what was saved.',
        'Clocks go back within a week. The clocks are nearly done pretending.',
        'Clocks go back within a week. The mornings will be glad of it.',
        "Daylight saving ends within a week. The sun's schedule stays as it is.",
      ],
      [
        'Clocks go back within a week. One hour is preparing an encore.',
        'Clocks go back within a week. An hour is coming back and expects a welcome.',
        'Clocks go back within a week. One hour will run twice. Plan accordingly.',
        'Clocks go back within a week. The week ahead has a spare hour in it.',
        'Clocks go back within a week. The missing hour has been found and is in transit.',
        'Clocks go back within a week. You are owed an hour. Payment is on its way.',
      ],
    ),
    'Forward Change': variants(
      [
        'Clocks go forward within a week. The clock has started saying its goodbyes.',
        'Clocks go forward within a week. The oven clock has been warned and does not care.',
        "Clocks go forward within a week. The sun's plans for the week are unchanged.",
        'Clocks go forward within a week. The car clock is about to be wrong again.',
        'Clocks go forward within a week. Your phone knows. It has always known.',
        'Daylight saving starts within a week. The daylight has not agreed to anything.',
        "Clocks go forward within a week. The dog's dinner is about to get confusing.",
        'Clocks go forward within a week. Now is a fine time to find the oven manual.',
        'Daylight saving starts within a week. The sundial is preparing a statement.',
        'Clocks go forward within a week. The clock is taking it one day at a time.',
        'Daylight saving starts within a week. The planet will not be adjusting.',
        'Clocks go forward within a week. The countdown is real. The saved daylight is not.',
        'Clocks go forward within a week. The bedside clock is quietly dreading it.',
      ],
      [
        'Clocks go forward within a week. One hour has been told not to come in.',
        'Clocks go forward within a week. One hour is in its final days.',
        'Clocks go forward within a week. An hour is about to be skipped. It knows.',
        'Clocks go forward within a week. One hour is on its farewell tour.',
        'Clocks go forward within a week. The week ahead is one hour short.',
        'Clocks go forward within a week. An hour will vanish. No magician is involved.',
        'Clocks go forward within a week. Use your hours now, while you have them all.',
      ],
    ),
  }),
});

const secondaryCatalogue = Object.freeze({
  broad: Object.freeze({
    daylightSaving: daylightSavingVariants,
    noEvent: noEventVariants,
    standardTime: standardTimeVariants,
  }),
  event: eventVariants,
  regional: regionalVariants,
});

type RegionalCatalogue = keyof typeof regionalVariants;

function regionalCatalogueFor(zoneId: string): RegionalCatalogue {
  if (zoneId === 'Australia/Lord_Howe') return 'lordHowe';
  if (zoneId.startsWith('Antarctica/')) return 'antarctic';
  if (zoneId.startsWith('Indian/')) return 'indianOcean';
  if (zoneId.startsWith('Pacific/')) return 'pacific';
  return 'mainland';
}

function stableHash(value: string) {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

function itemAt(items: readonly string[], index: number) {
  return items[((index % items.length) + items.length) % items.length]!;
}

function eligibleLines(pool: SecondaryVariants, zoneId: string) {
  return zoneId === 'Australia/Lord_Howe'
    ? pool.lines
    : [...pool.lines, ...pool.wholeHourLines];
}

// Catalogue order keeps similar lines together, so the pool is put in a fixed
// shuffled order. Stepping through it one opening at a time shows every line
// once before any repeats. Each line is hashed once: hashing inside the
// comparison made selection slow enough to time out the coverage run.
function lineForOpening(lines: readonly string[], opening: number) {
  const shuffled = lines
    .map((line) => ({ line, order: stableHash(line) }))
    .sort((a, b) => a.order - b.order)
    .map(({ line }) => line);
  return itemAt(shuffled, opening);
}

function selectSecondaryCopy(input: SecondaryCopyInput) {
  if (
    input.phase !== 'ordinary' &&
    input.phase !== 'no-event' &&
    input.event !== null
  ) {
    return lineForOpening(
      eligibleLines(
        eventVariants[input.phase][input.event.direction],
        input.zoneId,
      ),
      input.opening,
    );
  }

  const broad =
    input.phase === 'no-event'
      ? noEventVariants
      : input.status === 'Daylight saving time applies'
        ? daylightSavingVariants
        : standardTimeVariants;
  return lineForOpening(
    [
      ...eligibleLines(broad, input.zoneId),
      ...regionalVariants[regionalCatalogueFor(input.zoneId)],
    ],
    input.opening,
  );
}

const phaseLabels = {
  aftermath: 'Change recorded',
  approaching: 'Change approaching',
  'no-event': 'No change scheduled',
  ordinary: 'No change imminent',
  'reminder-day': 'Change within 24 hours',
  'reminder-week': 'Change within 7 days',
} as const satisfies Record<CivilTimeReportPhase, string>;

const unavailableMessages = {
  'before-coverage':
    'The selected instant precedes this Time-Zone Data Pack coverage.',
  'invalid-instant':
    'The current instant is invalid. Civil-time facts are hidden.',
  'unsupported-zone':
    'This Home Time Zone is not supported. Choose an Australian Home Time Zone.',
  'validity-expired':
    'The Validity Horizon has passed. New verified data is required before civil-time facts can be shown.',
} as const satisfies Record<CivilTimeDecisionUnavailableReason, string>;

export const civilTimeReport = Object.freeze({
  accessibility: Object.freeze({
    clock: (facts: {
      readonly abbreviation: string;
      readonly clock: string;
      readonly currentOffset: string;
    }) =>
      `Current time, ${facts.clock}, ${facts.abbreviation}, ${facts.currentOffset}`,
    countdown: (secondsUntil: number) =>
      `Countdown, ${formatAbsoluteDuration(secondsUntil)} until Change Event`,
    homeTimeZone: (facts: {
      readonly friendlyLabel: string;
      readonly zoneId: string;
    }) => `Home Time Zone, ${facts.friendlyLabel}, ${facts.zoneId}`,
    openZoneSelectionHint: 'Opens Australian Home Time Zone selection',
  }),
  changeEvent: Object.freeze({
    clocksMove: (offsetDeltaSeconds: number) =>
      `Clocks move ${formatOffsetAmount(offsetDeltaSeconds)}`,
    completedHeading: 'Change completed',
    countdown: (secondsUntil: number) =>
      `In ${formatAbsoluteDuration(secondsUntil)}`,
    countdownHeading: 'Countdown',
    date: formatDate,
    directionArrow: (direction: ChangeDirection) =>
      direction === 'Forward Change' ? '→' : '←',
    elapsed: (secondsUntil: number) => {
      const duration = formatAbsoluteDuration(secondsUntil);
      return duration === 'now' ? 'Applied now' : `${duration} ago`;
    },
    heading: (relation: 'completed' | 'upcoming') =>
      relation === 'completed' ? 'Recent Change Event' : 'Next Change Event',
    localTimeChange: (facts: {
      readonly after: LocalDateTime;
      readonly before: LocalDateTime;
      readonly context: HourCycleContext;
    }) =>
      `${formatTime(facts.before, facts.context)} → ${formatTime(facts.after, facts.context)}`,
    localTimeHeading: 'Local time',
    offsetChange: (facts: {
      readonly afterSeconds: number;
      readonly beforeSeconds: number;
    }) =>
      `${formatOffset(facts.beforeSeconds)} → ${formatOffset(facts.afterSeconds)}`,
    utcOffsetHeading: 'UTC offset',
  }),
  clock: Object.freeze({
    currentMetadata: (facts: {
      readonly abbreviation: string;
      readonly currentOffset: string;
    }) => `${facts.abbreviation} · ${facts.currentOffset}`,
    format: (facts: {
      readonly context: HourCycleContext;
      readonly localDateTime: LocalDateTime;
    }) => formatTime(facts.localDateTime, facts.context),
    utcOffset: formatOffset,
  }),
  decisionUnavailable: Object.freeze({
    fallbackZoneLabel: 'Unsupported Home Time Zone',
    heading: 'Civil-time decision unavailable',
    label: (freshness: 'decision-unavailable' | 'expired') =>
      freshness === 'expired' ? 'Refresh required' : 'Decision unavailable',
    message: (reason: CivilTimeDecisionUnavailableReason) =>
      Object.prototype.hasOwnProperty.call(unavailableMessages, reason)
        ? unavailableMessages[reason as CivilTimeDecisionUnavailableReason]
        : 'Civil-time facts are unavailable. Choose a supported Home Time Zone or try again later.',
  }),
  daylightSavingStatusHeading: 'Daylight Saving Status',
  document: Object.freeze({
    label: 'Daylight Saviour · Keeping civil time civil',
  }),
  homeTimeZoneHeading: 'Home Time Zone',
  noEvent: Object.freeze({
    body: 'No countdown required. Your Home Time Zone remains on its recorded offset.',
    heading: 'No Change Event scheduled within verified data',
    label: 'Change Event record',
    mark: '✓ Civil time left in peace',
  }),
  phaseLabel: (phase: CivilTimeReportPhase) => phaseLabels[phase],
  secondary: Object.freeze({
    catalogue: secondaryCatalogue,
    select: selectSecondaryCopy,
  }),
});
