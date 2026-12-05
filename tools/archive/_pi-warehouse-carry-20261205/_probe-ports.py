import socket, time
for port, name in [(8090,"app"), (5985,"winrm"), (3389,"rdp"), (1433,"sql")]:
    t=time.time()
    try:
        s=socket.create_connection(("36.140.66.163", port), timeout=25); s.close()
        print(f"{name:6} {port}: OK  {time.time()-t:.1f}s")
    except Exception as e:
        print(f"{name:6} {port}: FAIL {time.time()-t:.1f}s  {type(e).__name__} {getattr(e,'errno',None)}")
