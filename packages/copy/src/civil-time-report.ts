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
    'No daylight has actually been saved.',
    'Somewhere, a sundial is quietly being right.',
    'The car clock is now wrong until someone finds the manual.',
    'Humanity continues its bold experiment in lying to clocks.',
    'Daylight saving is on. The clock is going along with it, for now.',
    'The amount of daylight remains exactly what it was.',
    'The oven clock is holding out, as a matter of principle.',
    'Daylight saving is on. The universe, for its part, has not noticed.',
    'Daylight saving is on. It is the same day, worn slightly to the left.',
    "The savings have yet to appear in anyone's account.",
    'Daylight saving is on. The dog has been briefed and remains unconvinced.',
    'The clocks are pretending. Please play along.',
    'The Earth continues to spin at the usual rate.',
    'Nobody has found where the saved daylight is kept.',
    'Daylight saving is on. The microwave has not been told and is happier for it.',
    'The clock is ahead of itself and knows it.',
    'The sun rises when it likes. It always has.',
    'The blanket was cut at one end and sewn onto the other.',
    'The cat was never on any clock to begin with.',
    'The clock has stopped asking why.',
    'The sun has not been told which clock to follow.',
    'We changed the numbers and called it sunshine.',
    'The wall clock in the spare room objects in silence.',
    'The clock is correct. The clock is also embarrassed.',
    'Daylight saving is on. The tide has ignored the change entirely.',
    'The clocks moved. The daylight stayed where it was.',
    'The rooster is still using the old system.',
    'The clock is doing its best with what it was told.',
    'The stars remain unaffected. Enquiries were made.',
    'Time has been rearranged, not improved.',
    "Daylight saving is on. Your phone changed itself. It didn't ask either.",
    'Please do not ask the clock how it feels.',
    'The shadows have not been updated.',
    'A committee moved the clocks. The sun abstained.',
    'Every clock in the house now has its own opinion.',
    'Daylight saving is on. The clock was told this is temporary. It has heard that before.',
    'Daylight itself could not be reached for comment.',
    'The day is as long as the planet says, not the clock.',
    'Daylight saving is on. The chooks have declined to take part.',
    'Daylight saving is on. The clocks agreed to it. The clocks had no choice.',
    'The sun now peaks after midday. It was not asked.',
    'Evenings are brighter. Mornings are paying for it.',
    'The bedside clock is still loyal to the old time.',
    'The clocks are in costume until further notice.',
    'Daylight saving is on. This is a clock arrangement. The sky is not involved.',
    'Daylight saving is on. The idea is over a century old and still on trial.',
    'The moon is keeping the original timetable.',
    'Morning has been moved without its consent.',
    'The watch you never wear is wrong in a new way.',
    'The sun sets when it pleases and declines to comment.',
    'Reality is unchanged. Only the labels moved.',
    'Daylight saving is on. The clock in the hallway heard and chose not to act.',
    'The garden has not adjusted its plans.',
    'Daylight saving is on. It will be explained to you again next year.',
    'The curtains are fading at the usual rate.',
    'Daylight saving is on. The clock says so, and the clock is under instruction.',
    'Daylight saving is on. Somewhere, a grandfather clock is being stubborn about it.',
    'Daylight saving is on. The clouds were not informed and would not have cared.',
    'Sunrise is late by the clock and on time by the sun.',
    'The baby is still on the old schedule.',
    "Light is arriving on the sun's schedule, as usual.",
    'The daylight is being saved for what, nobody has said.',
    'The cows are milking to the old timetable.',
    'The sundial in the garden is a conscientious objector.',
    'The time shown is correct, by decree.',
    'Time is the same length. It just starts in a different spot.',
    'The birds start when they start.',
    'The stove clock could be fixed in seconds and will not be.',
  ],
  [
    'Clocks are an hour ahead. The sun was not consulted and has not changed its plans.',
    'The clock is an hour ahead and would rather not discuss it.',
    'Clocks are an hour ahead. That hour is on loan. Nobody remembers lending it.',
    'Clocks are an hour ahead. Ahead of what, exactly, is a fair question.',
    'Clocks are an hour ahead. The oven is an hour behind. Together they average out.',
    'Clocks are an hour ahead. The hour itself was not asked.',
    'Clocks are an hour ahead. One hour is missing. It is believed to be safe.',
    'Clocks are an hour ahead. Nothing has arrived an hour sooner as a result.',
    'One hour is away until further notice.',
    'The borrowed hour is not earning interest.',
    'Clocks are an hour ahead. An hour of morning has been relabelled as evening.',
    'Clocks are an hour ahead. The sundial is holding the line.',
    'Clocks are an hour ahead. Somewhere, an hour is wondering what it did wrong.',
    'Clocks are an hour ahead. The hour will be returned in roughly the same condition.',
    'Clocks are an hour ahead. We are all agreeing to this together, for some reason.',
    'Clocks are an hour ahead. It is later than the sun thinks.',
    'Clocks are an hour ahead. The car is an hour behind and intends to stay there.',
    'An hour was moved out of the morning. The morning noticed.',
    'Clocks are an hour ahead. The future, but only slightly, and only on the clock.',
    'Every clock is an hour ahead, except the one on the oven.',
    'Clocks are an hour ahead. The sun remains exactly where it was.',
  ],
);

const standardTimeVariants = variants(
  [
    'Standard time applies. This is the time. The other one is a hobby.',
    'The clock is finally allowed to be itself.',
    'Noon is, give or take, where the sun left it.',
    'The oven clock is right again, through no effort of its own.',
    'No daylight is being saved. None was last time either.',
    'The clocks are telling the truth, more or less.',
    'The kettle takes as long as ever.',
    'Standard time applies. This is the clock in its natural habitat.',
    'The car clock is correct again. It never doubted itself.',
    'Standard time applies. Enjoy it. Someone is already planning to move the clocks.',
    'The microwave feels vindicated.',
    'Standard time applies. The sun was not consulted this time either.',
    'Nothing has been borrowed. Nothing is owed.',
    'Time as originally intended, within reason.',
    'The clocks are plain, unseasoned and correct.',
    'Standard time applies. The dog never agreed to the other one.',
    'The clock has nothing to hide.',
    'Standard time applies. The chooks never left it.',
    'The clock is relaxed. Do not mention what comes next.',
    'The clock is wearing its own clothes again.',
    "Standard time applies. It's the factory setting for a reason.",
    'The universe has gone back to not noticing us.',
    'Every clock in the house agrees, briefly.',
    'The wall clock in the spare room was right all along.',
    'A rare outbreak of leaving things alone.',
    'The stubborn clocks have won this round.',
    'No hours were harmed in the making of this time.',
    'The clocks are resting between performances.',
    'Shadows and clocks are in broad agreement.',
    'Standard time applies. This is what the clock does when left alone.',
    'The daylight has been released back into the wild.',
    'The experiment is paused. Results remain inconclusive.',
    'The clock has put the costume away.',
    'Standard time applies. The planet is turning at the standard rate too.',
    'Midday is close to the middle of the day. Radical.',
    'The sky has offered no opinion either way.',
    'The birds had it right the whole time.',
    'The clock is content. It will not last.',
    'The clock asks that you remember it like this.',
    'Your phone is not planning anything. Yet.',
    'The oven and the phone agree. Savour it.',
    'Standard time applies. Greenwich would recognise it, with some arithmetic.',
    'Standard time applies. It is ordinary time, and ordinary is underrated.',
    'Nothing clever is being done to the clocks.',
    'The clocks are unsupervised and behaving well.',
    'Time is passing at one second per second.',
    'The blanket is back to its original length.',
    'The grandfather clock says it told you so.',
    'The cat remains unbothered, as before.',
    'The sundial would like its apology now.',
    'A good, honest time with no moving parts.',
    'The clock has been returned to its upright position.',
    'The sun rises without anyone adjusting it.',
    'Standard time applies. This is the control group.',
    'The kitchen timer was never involved.',
    'Nothing to see here, which is the point.',
    'Standard time applies. The stars were on it the whole time.',
    'Time, the way the planet makes it.',
    'The clock is being honest. It finds this restful.',
    'Calm has broken out among the clocks.',
    'The daylight is unsaved and seems fine.',
    'Nobody has to remember anything.',
    'Standard time applies. The wind sees no reason to change it.',
    'The time is the time. No tricks.',
    'The clock is taking this chance to recover.',
    'Sunrise and the alarm clock are on better terms.',
    'The clock you never changed is having its moment.',
    'The clocks are off duty from pretending.',
    'The clock and the rooster have settled their differences.',
    'All twenty-four hours are present and accounted for.',
    'The tide never changed and feels no need to gloat.',
    'Standard time applies. The original and, some say, the best.',
  ],
  [
    'The missing hour is back from wherever hours go.',
    'Every hour is back in its original position.',
    'The hour that went missing has not said where it was.',
    'No hour is on loan. Count them if you like.',
    'The clocks are not an hour ahead of anything.',
    'An hour ahead is a place the clocks no longer need to be.',
    'The stolen hour has been recovered. No arrests were made.',
    'Nobody is an hour ahead of themselves.',
    'The clocks owe nobody an hour.',
    'That hour of evening light is a morning hour again.',
    'The loaned hour is home and has unpacked.',
    'The car clock waited out the hour and was proven right.',
  ],
);

const noEventVariants = variants([
  'The hours here are free-range.',
  'No clock change is scheduled. The clock would like that in writing.',
  'Time will simply pass, as it did for millennia.',
  'The chooks may carry on as they were.',
  'The clocks have been spared. No reason was given.',
  'The oven clock is safe.',
  'Nothing will happen, right on time.',
  'The sun and the clock can keep ignoring each other.',
  'Please enjoy this uninterrupted time.',
  'The clock is free to make its own plans.',
  'The car clock can stand down.',
  'Time is being left to get on with it.',
  'The clock is thrilled, in its quiet way.',
  'The microwave will remain correct by accident.',
  'Your phone has nothing to do behind your back.',
  'The universe carries on, relieved.',
  "The dog's dinner is not under threat.",
  'The sundial sends its regards.',
  'This app has very little to do. It is at peace.',
  'No clock change is scheduled. Checking again will not hurry one along.',
  'Every hour will occur once, in order.',
  'No hour will be skipped, repeated or misplaced.',
  'The daylight is fending for itself.',
  'The daylight has nowhere it needs to be.',
  'The clocks are not going anywhere.',
  'The clock has checked twice and is cautiously pleased.',
  'Every day gets all twenty-four of its hours.',
  'A small victory for leaving things alone.',
  'The time is simply the time.',
  'No clock change is scheduled. The tide and the sun had nothing planned either.',
  'The rooster continues without correction.',
  'The cat expected nothing less.',
  'The clock can finally unclench.',
  "There is nothing to remember. You're doing it right.",
  'Somewhere, someone is resetting an oven. Not you.',
  'The grandfather clock may rest easy.',
  'The watch you never wear will stay right.',
  'The clocks have been left to their own devices.',
  'Time is continuous. Novel, we know.',
  'The minutes are following each other nicely.',
  'Midnight will arrive once per night.',
  "The clock's diary is gloriously empty.",
  'The birds were never going to change anyway.',
  'No clock change is scheduled. The moon had no plans to take part.',
  'Sunrise and sunset are a matter for the planet.',
  'The planet is handling the daylight itself.',
  'Daylight will be supplied by the sun, as is traditional.',
  'The stove, the car and the phone can all relax.',
  'The clock on the wall can stay on the wall.',
  'No ladder is required.',
  'The instruction manual can stay lost.',
  'No clock change is scheduled. The clock regards this as the correct amount of change.',
  'The clocks remain unbothered, and so may you.',
  'A reminder would have nothing to say.',
  'Time marches on, in a straight line for once.',
  'The hours are staying exactly where they were put.',
  'No hour is in any danger.',
  'The clock has nothing to dread.',
  'The clock thanks you for your concern.',
  'The clock hands may keep to their usual route.',
  'The cows have been informed and kept chewing.',
  'No clock change is scheduled. This is the whole announcement.',
  'No clock change is scheduled. We looked. Thoroughly. Twice.',
  'The clocks continue, unassisted and correct.',
  'Nothing will be gained, and nothing will be lost.',
  'The time you had is the time you get.',
  'The second hand goes round. That is all the movement.',
  'The calendar and the clock have nothing to argue about.',
  'Somewhere, a committee is disappointed.',
  'The clock has been left alone, as requested.',
  'No clock change is scheduled. Boring, in the best possible way.',
  'Time continues at the usual speed.',
  'The sun does the lighting. The clock does the counting.',
  "Dawn will turn up when it's ready.",
  'No clock change is scheduled. The weathervane is not waiting for one either.',
  'The clock would do a little dance if it had legs.',
  'Nothing to wind, reset or argue about.',
  'The shadows need not learn a new timetable.',
  'The clock is not bracing for anything.',
  'No clock change is scheduled. The stars would not have joined in anyway.',
  'The clock will keep doing the one thing it is good at.',
  'Nobody will ask you what the time really is.',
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
        'The oven clock is right again and insufferable about it.',
        'The clock is itself again and a little emotional.',
        'Daylight saving has ended. The daylight came through it without a scratch.',
        'The car clock was right to wait.',
        'Clocks went back. Your phone handled it. The microwave was already there.',
        'The dog is now early for everything.',
        'The sundial accepts your apology.',
        'Clocks went back. The sun did not notice this one either.',
        'Nobody has reported what was saved.',
        'The clocks have stopped pretending. It suits them.',
        'The stubborn clocks are having their moment.',
        'Mornings have their light back, no questions asked.',
        'The chooks did not notice anything had been wrong.',
      ],
      [
        'The hour has been returned, slightly used.',
        'One hour happened twice. Nobody is sure which one counted.',
        'The borrowed hour is home. It does not want to talk about it.',
        'You were given an hour. Do not ask where it has been.',
        'The hour came back. It looks the same, more or less.',
        'One hour ran twice. The second showing was much the same.',
        'The missing hour has been found, right where it was left.',
      ],
    ),
    'Forward Change': variants(
      [
        'The dog still wants dinner at the old time.',
        'Clocks went forward. The oven clock did not.',
        'Clocks went forward. The sun did not. Somebody should tell it.',
        'The clock is fine. It just needs a minute.',
        'Clocks went forward. Your phone did it by itself and wants no thanks.',
        'The car clock begins its long wait.',
        'The daylight is the same. The clock is different.',
        'The clock on the wall is still waiting for the ladder.',
        'The sundial is not speaking to anyone.',
        'The chooks were not consulted and did not move.',
        'Daylight saving has started. The saving part will be along any moment.',
        'The clock has done what was asked and feels strange.',
        'Half the clocks in the house have yet to hear.',
        'The universe continues to not care.',
      ],
      [
        'One hour did not happen. Please do not go looking for it.',
        'An hour is gone. It will be back when the clocks are.',
        'The missing hour left no forwarding address.',
        'One hour was skipped. It is said to be taking it well.',
        'The oven is now an hour behind and proud of it.',
        'An hour of morning light now works evenings.',
        'Somewhere, a skipped hour is wondering what happened.',
        'You did not lose an hour. It was taken.',
      ],
    ),
  }),
  approaching: Object.freeze({
    'Backward Change': variants(
      [
        'Clocks go back soon. Your phone will handle it. The microwave will need a word.',
        'The clock is trying not to look too pleased.',
        'Daylight saving ends soon. The sun will not notice that either.',
        'The oven clock is about to be right again by doing nothing.',
        "The car clock's patience is about to pay off.",
        'Whatever daylight was saved, nobody can find it.',
        'The sundial is preparing to accept apologies.',
        'Daylight saving ends soon. The experiment will resume next time, unchanged.',
        'The clock can almost be itself again.',
        'The dog has heard rumours about dinner.',
        'The clocks will stop pretending shortly.',
        'The stubborn clocks are about to be proven right.',
        'Daylight saving ends soon. The mornings are getting their light back.',
      ],
      [
        'The borrowed hour is on its way home.',
        'One hour is rehearsing for a second performance.',
        'An hour is coming back. Nobody knows where it has been.',
        'You will be handed an hour. Check it for damage.',
        'The hour that was taken will be quietly put back.',
        'One hour will happen twice. Start planning the second one.',
        'The loaned hour is due back, with no interest paid.',
      ],
    ),
    'Forward Change': variants(
      [
        'The clock has seen the calendar and gone quiet.',
        'The sun has made no changes to its schedule.',
        'Clocks go forward soon. The oven clock is already planning to ignore it.',
        'Clocks go forward soon. Your phone will do it without asking. The car will not.',
        'The clock asks that you not make a fuss.',
        'No extra daylight has been ordered.',
        'The daylight will be the same. The numbers will not.',
        'The dog has not been told. Nobody wants to tell the dog.',
        'Daylight saving starts soon. The sundial has said it will not be taking part.',
        'The chooks are not changing a thing.',
        "Clocks go forward soon. There is still time to pretend it isn't happening.",
        'The clock is practising its brave face.',
        'The universe has been notified and did not reply.',
        'Somewhere, a committee is very pleased with itself.',
      ],
      [
        'An hour will be taken and you will be told it is a gift.',
        'One hour has been asked to pack its things.',
        'One hour will not be happening. It has been informed.',
        'An hour is about to go missing, on purpose.',
        'Say goodbye to an hour. You will get it back, eventually.',
        'An hour of morning is being reassigned to the evening.',
        'One hour is living on borrowed time.',
      ],
    ),
  }),
  'reminder-day': Object.freeze({
    'Backward Change': variants(
      [
        'Clocks go back within 24 hours. The clock is trying to stay calm about it.',
        'The oven clock is about to be right. Do not touch it.',
        'Clocks go back within 24 hours. Your phone will do it. The microwave will not.',
        'Daylight saving ends within 24 hours. The sun was never part of it.',
        'The car clock is nearly through its ordeal.',
        'The clock wants no fuss and one small cheer.',
        'The saved daylight will not be handed out.',
        'The dog will expect dinner at the wrong time anyway.',
        'The sundial has cleared its schedule.',
        'The clocks get to stop pretending.',
        'Daylight saving ends within 24 hours. No results will be published.',
        'The clock on the wall wants the ladder back.',
      ],
      [
        'One hour will happen twice. Use the second one wisely.',
        'An hour is about to have a second go.',
        'A free hour is coming. Terms and conditions apply.',
        'One hour will repeat. It had more to say.',
        'The returned hour may show signs of wear.',
        'One day is about to run an hour long.',
        'The same hour, twice. It knows the way by now.',
      ],
    ),
    'Forward Change': variants(
      [
        'The clock has asked us to act surprised.',
        'The oven clock is ready to be wrong.',
        'Clocks go forward within 24 hours. Your phone will handle it. Trust the phone.',
        'The sun will turn up as normal, unaware.',
        'The clock is taking deep breaths.',
        'No daylight has arrived early to help.',
        'The dog will not be observing the change.',
        'The car clock is about to begin its long protest.',
        'The clock on the wall is waiting for a ladder.',
        'The sundial is unavailable for comment.',
        'Clocks go forward within 24 hours. The clock has never liked this part.',
        'Brace the microwave.',
        'It is too late to lodge an objection.',
        'The stars have been advised and shrugged.',
      ],
      [
        'One hour will be skipped. It had a good run.',
        'An hour is about to not happen.',
        'One hour has been cancelled. No refunds.',
        'One day is about to be an hour short.',
        'One hour is leaving. Do not wait up for it.',
        'The skipped hour will not be missed by the clock.',
        'Soon an hour will go from future to never.',
      ],
    ),
  }),
  'reminder-week': Object.freeze({
    'Backward Change': variants(
      [
        'The clock is counting the days, naturally.',
        'Clocks go back within a week. The oven clock has nearly waited it out.',
        'The daylight never knew it was being saved.',
        'The car clock is days away from being right.',
        'Clocks go back within a week. Your phone has it covered. The stove does not.',
        'Clocks go back within a week. The clock is allowed to look forward to it.',
        'The sundial is practising looking modest.',
        'The dog senses a change in dinner.',
        'Nobody has measured what was saved.',
        'The clocks are nearly done pretending.',
        'Clocks go back within a week. The mornings will be glad of it.',
        "The sun's schedule stays as it is.",
      ],
      [
        'One hour is preparing an encore.',
        'An hour is coming back and expects a welcome.',
        'One hour will run twice. Plan accordingly.',
        'The week ahead has a spare hour in it.',
        'The missing hour has been found and is in transit.',
        'You are owed an hour. Payment is on its way.',
      ],
    ),
    'Forward Change': variants(
      [
        'The clock has started saying its goodbyes.',
        'The oven clock has been warned and does not care.',
        "The sun's plans for the week are unchanged.",
        'The car clock is about to be wrong again.',
        'Your phone knows. It has always known.',
        'The daylight has not agreed to anything.',
        "The dog's dinner is about to get confusing.",
        'Now is a fine time to find the oven manual.',
        'The sundial is preparing a statement.',
        'The clock is taking it one day at a time.',
        'The planet will not be adjusting.',
        'The countdown is real. The saved daylight is not.',
        'Clocks go forward within a week. The bedside clock is quietly dreading it.',
      ],
      [
        'One hour has been told not to come in.',
        'One hour is in its final days.',
        'An hour is about to be skipped. It knows.',
        'One hour is on its farewell tour.',
        'The week ahead is one hour short.',
        'An hour will vanish. No magician is involved.',
        'Use your hours now, while you have them all.',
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
