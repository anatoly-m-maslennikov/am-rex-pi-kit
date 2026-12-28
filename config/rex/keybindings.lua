-- Rex shortcuts. Pi shortcuts live in ~/.pi/agent/keybindings.json.
rex.bind("cmd+t", "new_tab_here")

-- Move the current tab in the sidebar; these do not switch tabs.
rex.bind("cmd+alt+up", "client.tab.move.backward")
rex.bind("cmd+alt+down", "client.tab.move.forward")
rex.bind("cmd+alt+k", "client.tab.move.backward")
rex.bind("cmd+alt+j", "client.tab.move.forward")
