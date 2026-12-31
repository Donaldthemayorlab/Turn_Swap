// Runs start.html: the form that starts a real circle.
import { CircleRules } from "./circle-rules.js";
import { shareLink } from "./share-link.js";
import { SharedCircle } from "./shared-circle.js";
import { monthsFrom, naira } from "./words.js";

const byId = (id) => document.getElementById(id);

class StartPage {
  constructor() {
    const now = new Date();
    for (let ahead = 0; ahead < 12; ahead += 1) {
      const first = new Date(now.getFullYear(), now.getMonth() + ahead, 1);
      const value = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}`;
      byId("first-month").append(new Option(monthsFrom(value, 1)[0].label, value));
    }
    for (let count = 0; count < 5; count += 1) this.addPerson();

    byId("add").addEventListener("click", () => this.addPerson().focus());
    byId("people").addEventListener("click", (event) => this.removePerson(event.target.closest("button")));
    byId("form").addEventListener("input", () => this.render());
    byId("form").addEventListener("submit", (event) => { event.preventDefault(); this.create(); });
    this.render();
  }

  addPerson() {
    const line = document.createElement("li");
    const label = document.createElement("label");
    const month = document.createElement("span");
    const input = document.createElement("input");
    input.maxLength = 20;
    input.autocomplete = "off";
    label.append(month, input);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "plain";
    remove.textContent = "Remove";
    line.append(label, remove);
    byId("people").append(line);
    this.render();
    return input;
  }

  removePerson(button) {
    if (!button) return;
    button.closest("li").remove();
    this.render();
    byId("add").focus();
  }

  get inputs() {
    return [...byId("people").querySelectorAll("input")];
  }

  /** Whole naira, however the person typed it: "20,000" and "₦20 000" both count. */
  get contribution() {
    const digits = byId("contribution").value.replace(/[₦,\s]/g, "");
    return /^\d+$/.test(digits) ? Number(digits) : 0;
  }

  /** How many have already collected, or -1 for anything that isn't a number. */
  get collected() {
    const typed = byId("collected").value.trim();
    return /^\d*$/.test(typed) ? Number(typed) : -1;
  }

  /** Put the right month beside each name, and show what one person collects. */
  render() {
    const { inputs, contribution } = this;
    const people = inputs.length + Math.max(this.collected, 0);
    const months = monthsFrom(byId("first-month").value, inputs.length);
    inputs.forEach((input, index) => {
      input.previousElementSibling.textContent = months[index].label;
      const remove = input.closest("li").querySelector("button");
      remove.hidden = inputs.length <= CircleRules.FEWEST;
      remove.setAttribute("aria-label", `Remove the person for ${months[index].label}`);
    });
    byId("add").hidden = inputs.length >= CircleRules.MOST;
    byId("collects").textContent = contribution ? `With ${people} people, one person collects ${naira(contribution * people)} each month.` : "";
  }

  async create() {
    const form = {
      name: byId("name").value,
      contribution: this.contribution,
      firstMonth: byId("first-month").value,
      members: this.inputs.map((input) => input.value),
      collected: this.collected,
      leavingRule: byId("leaving-rule").value,
    };
    // The server checks this again. Checking here first saves a trip when something is missing.
    let outcome = CircleRules.create(form);
    if (outcome.ok) {
      byId("create").disabled = true;
      byId("status").textContent = "Creating your circle…";
      outcome = await SharedCircle.start(form);
      byId("create").disabled = false;
    }
    byId("status").textContent = outcome.ok ? "" : outcome.reason;
    if (outcome.ok) this.showLink(form.name.trim(), outcome.id);
  }

  showLink(name, id) {
    const link = new URL(`./#circle=${id}`, location.href).href;
    byId("form").hidden = true;
    byId("ready").hidden = false;
    byId("link").textContent = link;
    byId("link").href = link;
    byId("open").href = link;
    shareLink(byId("share"), byId("copy"), () => ({ name, link }));
    byId("ready-title").focus();
  }
}

new StartPage();
