; Allow other devices on the hotel's Private network to reach the bundled
; shared server on TCP 4321. Non-fatal: if the firewall command is blocked by
; policy, the operator can add the rule manually (see docs/NETWORK_SETUP.md).
!macro NSIS_HOOK_POSTINSTALL
  ExecWait 'netsh advfirewall firewall add rule name="Amirable HM Shared Server (TCP 4321)" dir=in action=allow protocol=TCP localport=4321 profile=private'
!macroend
