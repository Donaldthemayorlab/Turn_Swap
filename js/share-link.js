// The two buttons that send a circle's link to its members.

/**
 * @param {HTMLButtonElement} share  Opens the phone's own share menu. Hidden where the
 *   browser has none.
 * @param {HTMLButtonElement} copy  Copies the link.
 * @param {function(): {name: string, link: string}} circle  The circle to share.
 */
export function shareLink(share, copy, circle) {
  const message = ({ name }) => `Let's see if swapping months helps anyone in ${name}. Open the link, pick your name and rank the months. The site doesn't show your ranking to anyone, not even me, and it never asks for money or bank details.`;
  share.hidden = !navigator.share;
  share.addEventListener("click", () => {
    const { name, link } = circle();
    // Closing the menu without sharing rejects the promise. That is not a problem.
    navigator.share({ title: name, text: message({ name }), url: link }).catch(() => {});
  });
  copy.addEventListener("click", async () => {
    const { link } = circle();
    try {
      await navigator.clipboard.writeText(link);
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "Copy it from the address bar";
    }
    setTimeout(() => { copy.textContent = "Copy the link"; }, 3000);
  });
}
