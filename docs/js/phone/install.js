// "Add to the home screen": Chrome offers it once, and the app shows the button where it fits.

let offer = null;
export const canInstall = () => !!offer;
export function keepOffer(e) {
  e.preventDefault();
  offer = e;
}
export function install() {
  offer.prompt();
  offer = null;
}
