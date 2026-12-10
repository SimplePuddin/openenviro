"""Keep both installable icons valid and their contribution to the offline budget bounded."""
from pathlib import Path
import struct
import unittest
import zlib

ROOT = Path(__file__).resolve().parents[2]
ICONS = ROOT / 'apps/web/public/icons'


class PwaIconTests(unittest.TestCase):
    def test_indexed_png_dimensions_integrity_and_decoded_rows(self):
        for dimension in (192, 512):
            with self.subTest(dimension=dimension):
                data = (ICONS / f'icon-{dimension}.png').read_bytes()
                self.assertEqual(data[:8], b'\x89PNG\r\n\x1a\n')
                offset = 8
                chunks = []
                while offset < len(data):
                    size, kind = struct.unpack_from('>I4s', data, offset)
                    end = offset + size + 12
                    self.assertLessEqual(end, len(data))
                    content = data[offset + 8:end - 4]
                    self.assertEqual(zlib.crc32(kind + content), struct.unpack_from('>I', data, end - 4)[0])
                    chunks.append((kind, content))
                    offset = end
                self.assertEqual(offset, len(data))
                self.assertEqual(chunks[0][0], b'IHDR')
                self.assertEqual(struct.unpack('>IIBBBBB', chunks[0][1]), (dimension, dimension, 8, 3, 0, 0, 0))
                self.assertEqual(chunks[-1], (b'IEND', b''))
                palette = [value for kind, value in chunks if kind == b'PLTE']
                self.assertEqual(len(palette), 1)
                self.assertEqual(len(palette[0]), 256 * 3)
                colors = {palette[0][i:i + 3] for i in range(0, len(palette[0]), 3)}
                self.assertTrue({bytes((16,25,20)), bytes((25,39,30)), bytes((131,219,160))}.issubset(colors))
                self.assertNotIn(b'tRNS', [kind for kind, _ in chunks])
                decoder = zlib.decompressobj()
                pixels = decoder.decompress(b''.join(value for kind, value in chunks if kind == b'IDAT'), dimension * (dimension + 1) + 1)
                self.assertEqual(len(pixels), dimension * (dimension + 1))
                self.assertTrue(decoder.eof)
                self.assertFalse(decoder.unused_data or decoder.unconsumed_tail)
                self.assertTrue(all(pixels[i] <= 4 for i in range(0, len(pixels), dimension + 1)))

    def test_icon_payload_stays_within_repaired_budget(self):
        self.assertLessEqual(sum((ICONS / f'icon-{n}.png').stat().st_size for n in (192, 512)), 21000)
