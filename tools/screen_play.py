"""Play through the screen: an own server, an own browser client, and a robot that sees only the page.

The words after the command go to frontend/scripts/play.mjs. With `tutorial` as the first word, somebody plays the
tutorial instead who taps only what the golden frame surrounds (frontend/scripts/tutorial.mjs).
"""

import asyncio
import os
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

import httpx
from server import Failed, Server

FRONTEND = Path(__file__).parent.parent / "frontend"
PICTURES = Path(__file__).parent.parent / "tmp" / "play"
VITE = "node_modules/.bin/vite"


async def client_is_up(url: str) -> None:
    async with httpx.AsyncClient() as client:
        for _ in range(300):
            try:
                if (await client.get(f"{url}/api/v1/features")).is_success:
                    return
            except httpx.TransportError:
                pass
            await asyncio.sleep(0.1)
    raise Failed("the browser client does not start")


async def main(words: list[str]) -> int:
    PICTURES.mkdir(parents=True, exist_ok=True)
    for old in PICTURES.glob("*.png"):
        old.unlink()
    with socket.socket() as free:
        free.bind(("localhost", 0))
        port = free.getsockname()[1]
    with tempfile.TemporaryDirectory() as built:  # the client as real players get it
        build = subprocess.run([VITE, "build", "--outDir", built], cwd=FRONTEND, capture_output=True, text=True)
        if build.returncode:
            raise Failed(f"the client cannot be built:\n{build.stderr[-2000:]}")
        return await play(words, [VITE, "preview", "--outDir", built, "--port", str(port), "--strictPort"], port)


async def play(words: list[str], command: list[str], port: int) -> int:
    async with Server() as server:
        env = os.environ | {"API_PORT": str(server.port), "UI_PORT": str(port), "PICTURES": str(PICTURES)}
        quiet = subprocess.DEVNULL
        with subprocess.Popen(command, cwd=FRONTEND, env=env, stdout=quiet, stderr=quiet) as client:
            try:
                await client_is_up(f"http://localhost:{port}")
                script = "scripts/tutorial.mjs" if words[:1] == ["tutorial"] else "scripts/play.mjs"
                robot = await asyncio.create_subprocess_exec("node", script, *words, cwd=FRONTEND, env=env)
                return await robot.wait()
            finally:
                client.terminate()


if __name__ == "__main__":
    try:
        sys.exit(asyncio.run(main(sys.argv[1:])))
    except Failed as problem:
        sys.exit(f"WRONG: {problem}")
