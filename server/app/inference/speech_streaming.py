"""Opt-in speech delivery; completed results alone establish successful synthesis."""
import asyncio
import contextlib
import json

from fastapi.responses import StreamingResponse

from server.app.diagnostics.exceptions import describe
from server.app.diagnostics.provider_errors import sanitize

MEDIA_TYPE = 'application/x-ndjson'


class Spoken(StreamingResponse):
    """The money for it is set aside already. Whoever asks the provider settles that; if it never comes to it, because
    the listener has gone, the money is given back here."""

    def __init__(self, body, give_back):
        super().__init__(body, media_type=MEDIA_TYPE, headers={'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no'})
        self.asked = False
        self.over = False
        self.give_back = give_back

    def ask(self):
        """Whether the provider may still be asked. From then on the money is no concern of this answer."""
        self.asked = not self.over
        return self.asked

    async def __call__(self, scope, receive, send):
        try:
            await super().__call__(scope, receive, send)
        finally:
            self.over = True
            if not self.asked:
                await self.give_back()


def response(execute, slots, private, give_back):
    async def body():
        queue = asyncio.Queue(maxsize=2)
        sequence = 0

        async def emit(value):
            nonlocal sequence
            record = {'version': 3, 'seq': sequence, **value}
            sequence += 1
            await queue.put((json.dumps(record, ensure_ascii=True, allow_nan=False) + '\n').encode())

        async def produce():
            try:
                async with slots:
                    await emit({'type': 'start', 'format': 'pcm_s16le', 'sample_rate': 24000, 'channels': 1})
                    if not spoken.ask():
                        return
                    result, usage = await execute(lambda chunk: emit({'type': 'audio', **chunk}))
                    await emit({'type': 'complete', 'usage': usage})
            except Exception as error:
                if asyncio.current_task().cancelling():
                    raise asyncio.CancelledError() from error
                details = describe(error, private=private)
                await emit({'type': 'error', 'code': getattr(error, 'code', 'SPEECH_STREAM_FAILED'),
                            'status': getattr(error, 'status_code', None),
                            'message': 'Speech generation did not complete.',
                            'provider_error': sanitize(getattr(error, 'provider_error', None), private),
                            'diagnostics': sanitize(getattr(error, 'diagnostics', None), private),
                            'exception': details})
            finally:
                # Cancellation must not wait on a full delivery queue.
                if not asyncio.current_task().cancelling():
                    await queue.put(None)

        task = asyncio.create_task(produce())
        try:
            while True:
                chunk = await queue.get()
                if chunk is None:
                    break
                yield chunk
        finally:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task

    spoken = Spoken(body(), give_back)
    return spoken
