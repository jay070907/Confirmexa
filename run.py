"""
Confirmexa — Application Entry Point.
Run this file to start the development server.

Usage:
    python run.py              → Start on http://127.0.0.1:5000
    python run.py --port 8080  → Start on http://127.0.0.1:8080
"""

import os
import sys
import argparse
import webbrowser
import logging

# Add the project root to sys.path to resolve 'backend' imports properly
curr_dir = os.path.dirname(os.path.abspath(__file__))
if curr_dir not in sys.path:
    sys.path.insert(0, curr_dir)

from backend.config import Config
from backend.app import create_app

logger = logging.getLogger(__name__)


def main():
    parser = argparse.ArgumentParser(description='Confirmexa')
    parser.add_argument('--host', default=Config.HOST, help='Host to bind to')
    parser.add_argument('--port', type=int, default=Config.PORT, help='Port to listen on')
    parser.add_argument('--debug', action='store_true', help='Enable debug mode')
    parser.add_argument('--no-browser', action='store_true', help='Don\'t open browser on start')

    args = parser.parse_args()
    Config.HOST = args.host
    Config.PORT = args.port
    Config.DEBUG = args.debug

    app = create_app()

    url = f"http://{args.host}:{args.port}"
    print()
    print("=" * 60)
    print("  CONFIRMEXA  v1.0.0")
    print("=" * 60)
    print(f"  Server:   {url}")
    print(f"  Debug:    {'ON' if args.debug else 'OFF'}")
    print(f"  Database: {Config.DB_PATH}")
    print("=" * 60)
    print()

    if not args.no_browser:
        webbrowser.open(url)

    if args.debug:
        app.run(host=args.host, port=args.port, debug=True)
    else:
        try:
            from waitress import serve
            print("  Starting production server (Waitress)...")
            serve(app, host=args.host, port=args.port, threads=4)
        except ImportError:
            logger.warning("Waitress not installed, falling back to Flask dev server.")
            app.run(host=args.host, port=args.port, debug=False)


if __name__ == '__main__':
    main()
