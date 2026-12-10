
import asyncio
import unittest

from pydantic import ValidationError
from langchain_core.messages import AIMessage

from lesson17_lab import (
    PROMPT,
    CHAIN,
    STREAM,
    QUESTIONS,
    Answer,
    direct,
    structured,
    async_run,
    provider_message,
    provider_json,
    to_ai_message,
    build_adapter_chain,
)


class Lesson17Tests(unittest.TestCase):

    def test_roles(self):
        self.assertEqual(
            [
                m.type
                for m in PROMPT.invoke(
                    {"question": QUESTIONS[0]}
                ).to_messages()
            ],
            ["system", "human"],
        )

    def test_direct_equivalence(self):
        for q in QUESTIONS:
            self.assertEqual(
                CHAIN.invoke({"question": q}),
                direct(q),
            )

    def test_structure(self):
        self.assertEqual(
            structured(QUESTIONS[0]).sources,
            ["FALL-01"],
        )

        self.assertTrue(structured("날씨").abstained)

    def test_invalid(self):
        with self.assertRaises(ValidationError):
            Answer.model_validate({
                "answer": "8개",
                "abstained": "false",
            })

    def test_no_sources(self):
        with self.assertRaises(ValidationError):
            Answer(
                answer="8개",
                sources=[],
                abstained=False,
            )

    def test_batch(self):
        self.assertEqual(
            CHAIN.batch([
                {"question": q}
                for q in QUESTIONS
            ]),
            [direct(q) for q in QUESTIONS],
        )

    def test_async(self):
        self.assertEqual(
            asyncio.run(async_run()),
            [direct(q) for q in QUESTIONS],
        )

    def test_stream(self):
        parts = list(
            STREAM.stream({
                "question": QUESTIONS[0],
            })
        )

        self.assertGreater(len(parts), 1)
        self.assertEqual("".join(parts), "8개")

    def test_adapter_equivalence(self):
        for question in QUESTIONS:
            with self.subTest(question=question):
                data = {"question": question}
                value = PROMPT.invoke(data)

                raw_a = provider_message(value)
                raw_b = provider_json(value)

                self.assertIsInstance(raw_a, AIMessage)
                self.assertIsInstance(raw_b, dict)

                for raw in (raw_a, raw_b):
                    adapted = to_ai_message(raw)

                    self.assertIsInstance(adapted, AIMessage)
                    self.assertEqual(
                        adapted.content,
                        direct(question),
                    )

                for provider in (provider_message, provider_json):
                    result = build_adapter_chain(
                        provider
                    ).invoke(data)

                    self.assertEqual(
                        str(result),
                        direct(question),
                    )

    def test_adapter_rejects_unsupported_output(self):
        cases = [
            "unsupported",
            None,
            123,
            {},
            {"output": []},
            {"output": [{"type": "image"}]},
            {"output": [{"type": "text"}]},
            {"output": [{"type": "text", "text": 123}]},
            {"output": [{"type": "text", "text": ""}]},
            {"output": [None]},
        ]

        for raw in cases:
            with self.subTest(raw=raw):
                with self.assertRaises((TypeError, ValueError)):
                    to_ai_message(raw)


if __name__ == "__main__":
    unittest.main()
