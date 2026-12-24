ObjC.import('AppKit');
ObjC.import('CoreGraphics');
ObjC.bindFunction('CGPreflightPostEventAccess', ['bool', []]);

function quote(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  return lines.map((line) => '> ' + line).join('\n') + '\n\n';
}

function snapshot(pasteboard) {
  const saved = $.NSMutableArray.array;
  const items = pasteboard.pasteboardItems;
  for (let i = 0; i < items.count; i++) {
    const original = items.objectAtIndex(i);
    const copy = $.NSPasteboardItem.alloc.init;
    const types = original.types;
    for (let j = 0; j < types.count; j++) {
      const type = types.objectAtIndex(j);
      const data = original.dataForType(type);
      if (!data || data.isNil() || !copy.setDataForType(data, type)) {
        throw new Error('Could not preserve clipboard data.');
      }
    }
    saved.addObject(copy);
  }
  return saved;
}

function paste() {
  if (!$.CGPreflightPostEventAccess()) {
    // Keep the working Apple Events path if direct event posting lacks permission.
    Application('System Events').keystroke('v', { using: ['command down'] });
    return;
  }
  for (const down of [true, false]) {
    const event = $.CGEventCreateKeyboardEvent(null, 9, down); // ANSI V
    $.CGEventSetFlags(event, $.kCGEventFlagMaskCommand);
    $.CGEventPost($.kCGSessionEventTap, event);
  }
}

// osascript calls this entry point after loading the script.
// eslint-disable-next-line no-unused-vars
function run(argv) {
  if (argv[0] === '--test') return quote(argv[1] || '');
  const pasteboard = $.NSPasteboard.generalPasteboard;
  const originalCount = Number(pasteboard.changeCount);
  const text = ObjC.unwrap(pasteboard.stringForType($.NSPasteboardTypeString));
  if (typeof text !== 'string' || !text.length) return;
  const saved = snapshot(pasteboard);
  if (Number(pasteboard.changeCount) !== originalCount) return;

  const replacement = $.NSPasteboardItem.alloc.init;
  if (!replacement.setStringForType($(quote(text)), $.NSPasteboardTypeString)) return;
  let writtenCount = Number(pasteboard.clearContents);
  try {
    if (!pasteboard.writeObjects($.NSArray.arrayWithObject(replacement))) {
      throw new Error('Could not prepare quoted clipboard text.');
    }
    writtenCount = Number(pasteboard.changeCount);
    paste();
    // Paste consumers usually read asynchronously. Do not clobber a later copy.
    delay(0.5);
  } finally {
    if (Number(pasteboard.changeCount) === writtenCount) {
      void pasteboard.clearContents;
      if (saved.count) pasteboard.writeObjects(saved);
    }
  }
}
