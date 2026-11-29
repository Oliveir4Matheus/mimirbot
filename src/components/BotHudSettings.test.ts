import { describe, expect, it } from "vitest";

import { acceleratorFromKeyboard } from "./BotHudSettings";

describe("Bot HUD shortcut recorder", () => {
  it("records the default shape with CommandOrControl and letters or numbers", () => {
    expect(acceleratorFromKeyboard({ code: "KeyM", ctrlKey: true, metaKey: false, altKey: true, shiftKey: false }))
      .toBe("CommandOrControl+Alt+M");
    expect(acceleratorFromKeyboard({ code: "Digit9", ctrlKey: false, metaKey: true, altKey: false, shiftKey: true }))
      .toBe("CommandOrControl+Shift+9");
    expect(acceleratorFromKeyboard({ code: "F8", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }))
      .toBe("CommandOrControl+F8");
  });

  it("ignores a lone modifier and keys without a modifier", () => {
    expect(acceleratorFromKeyboard({ code: "ControlLeft", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false })).toBeNull();
    expect(acceleratorFromKeyboard({ code: "KeyM", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false })).toBeNull();
  });

  it("names navigation keys the way Electron does", () => {
    expect(acceleratorFromKeyboard({ code: "ArrowUp", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false }))
      .toBe("CommandOrControl+Up");
    expect(acceleratorFromKeyboard({ code: "Space", ctrlKey: false, metaKey: false, altKey: true, shiftKey: false }))
      .toBe("Alt+Space");
  });
});
