// Drinks library page. PLACEHOLDER: lists recipe names only.
// To log a recipe: M.addDrink(app.state, M.recipeToDrinkInput(recipe, app.state.settings), Date.now()),
// then app.commit(...) and track("drink_logged", { kind, category, fromRecipe: true }).
import { boot, $, el } from "./ui.js";
import { search } from "./recipes.js";

await boot();
const list = await search("").catch(() => []);
$("recipes").replaceChildren(...list.map((r) => el("li", { text: r.name })));
