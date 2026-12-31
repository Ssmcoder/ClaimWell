import os,sys,socket,threading,webbrowser,uvicorn
from server.app import app,TOKEN,BASE
if __name__=='__main__':
    from dotenv import load_dotenv
    load_dotenv(BASE / '.env', interpolate=False)
    if not (BASE/'dist'/'index.html').exists():sys.exit('Missing built UI. Run npm ci followed by npm run build.')
    port=int(os.getenv('CW_PORT','8743'))
    url=f'http://127.0.0.1:{port}/'
    import pathlib
    from server.app import STATE
    with socket.socket() as probe:
        if probe.connect_ex(('127.0.0.1',port))==0:
            print('This local port is already in use. If ClaimWell is running, visit '+url)
            print('For your local review code see .local/reviewer.txt beside the launcher.')
            sys.exit(2)
    key_file=STATE/'reviewer.txt'
    with open(key_file,'w',encoding='utf8',opener=lambda path,flags:os.open(path,flags,0o600)) as f:f.write(TOKEN+'\n')
    print('ClaimWell local research preview\n'+url+'\nKeep this window open. Ctrl+C stops the application.\nPrivate reviewer code (8 hours, changes on restart): '+TOKEN,flush=True)
    if '--open' in sys.argv:threading.Timer(1.5,lambda:webbrowser.open(url)).start()
    server=uvicorn.Server(uvicorn.Config(app,host='127.0.0.1',port=port,proxy_headers=False,access_log=False,log_level='warning'))
    def watch_stop():
        import time
        while not server.should_exit:
            time.sleep(0.5)
            try:
                if not key_file.exists() or key_file.read_text(encoding='utf8').strip()!=TOKEN:
                    server.should_exit=True
            except OSError:pass
    threading.Thread(target=watch_stop,daemon=True).start()
    try:server.run()
    finally:
        if key_file.exists() and key_file.read_text().strip()==TOKEN:key_file.unlink()
