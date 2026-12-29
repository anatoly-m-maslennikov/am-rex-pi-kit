-- Rex shortcuts. Pi shortcuts live in ~/.pi/agent/keybindings.json.
rex.bind("cmd+t", "new_tab_here")

-- Move the current tab in the sidebar; these do not switch tabs.
-- Karabiner sends these when Ctrl+Cmd+[ or Ctrl+Cmd+] is pressed in Rex.
rex.bind("cmd+alt+k", "client.tab.move.backward")
rex.bind("cmd+alt+j", "client.tab.move.forward")
