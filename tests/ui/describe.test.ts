// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { analyse, type Finding } from '../../src/core/analysis';
import { exampleRoom } from '../../src/core/example';
import { findingText } from '../../src/ui/describe';

function contradictionText(change: (finding: Extract<Finding, { code: 'contradiction' }>) => void) {
    const room = exampleRoom('example', 'Example');
    room.walls[5]!.corner.measured = false;
    const analysis = analyse(room);
    const [finding] = analysis.findings;
    if (finding?.code !== 'contradiction') throw new Error('No contradiction');
    change(finding);
    return findingText(room, analysis, finding);
}

describe('a contradiction without a name', () => {
    it('lists the numbers that could be wrong, with what they would have to be', () => {
        const { text, links } = contradictionText(() => undefined);
        expect(text).toContain('Read one of them a second time');
        expect(links.length).toBeGreaterThan(1);
        expect(links[0]!.label).toMatch(/^Wall F: 3,905 mm → 3,80\d mm$/);
    });

    it('says what to do when no single number explains it', () => {
        const { text, links } = contradictionText((finding) => {
            finding.oneIsEnough = false;
        });
        expect(text).toContain('Read these again, starting with the first');
        expect(text).toContain('set a larger tolerance');
        expect(links.length).toBeGreaterThan(0);
    });
});
