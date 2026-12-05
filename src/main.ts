import { Game } from "./app";

const root = document.querySelector<HTMLElement>("#app");
if (!root) throw new Error("missing app");
new Game(root);
