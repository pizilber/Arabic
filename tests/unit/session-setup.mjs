// A phone in virtual time for tests of a lesson. It has to be there before the modules of the app are loaded.
import { installClock } from '../sim/clock.mjs';
import { installFiles, installPage, installSound, installStorage } from '../sim/phone.mjs';
import { ANSWER, makeGoogle } from '../sim/google.mjs';

export const clock = installClock();
export const shelves = installStorage();
installPage();
/** What was heard, in its order: the key of each recording, with its speed when it is not the usual one. */
export const heard = [];
installSound((name, rate) => heard.push(rate === 1 ? name : `${name} ×${rate}`));
/** What he asks, and what comes back. */
export const google = makeGoogle({ asked: ANSWER.heard });
installFiles(google);
