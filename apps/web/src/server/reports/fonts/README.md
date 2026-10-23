# Report fonts

These fonts are bundled on the server for deterministic PDF downloads; they are not browser assets.

- `NotoSans-Regular.ttf`: [Noto fonts](https://github.com/notofonts/noto-fonts/tree/main/hinted/ttf/NotoSans), SIL Open Font License in `OFL.txt`.
- `NotoSansSC-Regular.ttf`: static weight 400 generated with fontTools `instantiateVariableFont` from [Google Fonts Noto Sans SC](https://github.com/google/fonts/tree/main/ofl/notosanssc). License in `CJK-OFL.txt`.

The PDF renderer embeds only used glyphs. A static TrueType fallback avoids invalid CFF font subsets in PDF viewers. Characters unsupported by both fonts are represented explicitly as Unicode escapes, and the original Unicode values are retained in the PDF's `report.json` attachment.
