"""Check the two actual JUnit reports before publishing images."""
import xml.etree.ElementTree as ET

for path, minimum in [('reports/junit.xml', 31), ('reports/ai-junit.xml', 12)]:
    cases = ET.parse(path).getroot().findall('.//testcase')
    bad = [c for c in cases if any(c.find(tag) is not None
           for tag in ('failure', 'error', 'skipped'))]
    if len(cases) < minimum or bad:
        raise SystemExit(f'Quality Gate FAILED: {path}: cases={len(cases)}, bad={len(bad)}')
    print(f'Quality Gate PASS: {path}: {len(cases)} cases')
