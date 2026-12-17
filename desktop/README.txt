SaveSwap for Linux (64-bit Intel and AMD)

Run ./SaveSwap in this folder.

If it stops with a message about the "SUID sandbox helper", your system blocks the sandbox for
unpacked programs. Use the .deb package, or run these once in this folder:

  sudo chown root chrome-sandbox
  sudo chmod 4755 chrome-sandbox
