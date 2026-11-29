import {
    EnquiryStatus,
    EnquiryType,
    Prisma,
    RuleType,
    Showroom,
} from '../generated/prisma/client.js';

// Local-only demo data behind SEED_DEMO (Phase 3 §13). Fixed keys keep it
// idempotent: builds by AVERO Code (BR-14 alphabet), enquiries by id.
// Builds snapshot prices from the seeded catalogue (BR-16, BR-17).

const DEMO_BUILDS = [
    {
        code: 'AV-DEMQ2X7K',
        trim: 'gt-launch-edition',
        selected: ['paint-titanium-silver', 'wheel-21-forged-graphite'],
    },
    {
        code: 'AV-DEMR8C4N',
        trim: 'gt-launch-edition',
        selected: [
            'paint-obsidian-black',
            'wheel-21-carbon',
            'pkg-performance',
        ],
    },
    {
        code: 'AV-DEMT5H9P',
        trim: 'gt-touring',
        selected: ['paint-ivory-pearl', 'wheel-21-forged-graphite'],
    },
];

const CONSENT_AT = new Date('2026-11-20T10:00:00.000Z');

const DEMO_ENQUIRIES = [
    {
        id: 'demo-enquiry-general',
        type: EnquiryType.general,
        name: 'Demo Visitor',
        email: 'visitor@example.com',
        message: 'When will the RS open for configuration?',
        status: EnquiryStatus.new,
    },
    {
        id: 'demo-enquiry-vehicle',
        type: EnquiryType.vehicle,
        name: 'Demo Buyer',
        email: 'buyer@example.com',
        phone: '+351 210 000 000',
        message: 'I would like a quote for this build.',
        build: 'AV-DEMR8C4N',
        status: EnquiryStatus.contacted,
    },
    {
        id: 'demo-enquiry-test-drive',
        type: EnquiryType.test_drive,
        name: 'Demo Driver',
        email: 'driver@example.com',
        message: 'A weekday morning works best.',
        build: 'AV-DEMQ2X7K',
        preferredDate: new Date('2026-12-15'),
        showroom: Showroom.lisbon_atelier,
        status: EnquiryStatus.scheduled,
    },
];

export async function seedDemo(tx: Prisma.TransactionClient): Promise<void> {
    const revision = await tx.catalogueRevision.aggregate({
        _max: { version: true },
    });
    const rulesVersion = revision._max.version ?? 0;
    const included = await tx.optionRule.findMany({
        where: { type: RuleType.includes },
        select: {
            option: { select: { code: true } },
            targetOption: { select: { code: true } },
        },
    });

    const rows: Prisma.BuildCreateManyInput[] = [];
    for (const demo of DEMO_BUILDS) {
        const trim = await tx.trim.findUniqueOrThrow({
            where: { code: demo.trim },
            select: {
                id: true,
                basePrice: true,
                options: {
                    where: { option: { code: { in: demo.selected } } },
                    select: { price: true },
                },
            },
        });
        const optionsPrice = trim.options.reduce((sum, o) => sum + o.price, 0);
        const includedOptionCodes = included.flatMap((rule) =>
            rule.targetOption && demo.selected.includes(rule.option.code)
                ? [rule.targetOption.code]
                : [],
        );
        rows.push({
            code: demo.code,
            trimId: trim.id,
            trimCode: demo.trim,
            selectedOptionCodes: demo.selected,
            includedOptionCodes,
            basePrice: trim.basePrice,
            optionsPrice,
            totalPrice: trim.basePrice + optionsPrice,
            rulesVersion,
        });
    }
    // Builds are immutable snapshots (INV-06, Q-DI-03): an existing code is
    // skipped, never rewritten, so no build path updates a row.
    await tx.build.createMany({ data: rows, skipDuplicates: true });
    const saved = await tx.build.findMany({
        where: { code: { in: DEMO_BUILDS.map((b) => b.code) } },
        select: { id: true, code: true },
    });
    const buildIds = new Map(saved.map((b) => [b.code, b.id]));

    for (const { id, build, ...enquiry } of DEMO_ENQUIRIES) {
        const data = {
            ...enquiry,
            buildId: build ? (buildIds.get(build) ?? null) : null,
            consent: true,
            consentAt: CONSENT_AT,
        };
        await tx.enquiry.upsert({
            where: { id },
            create: { id, ...data },
            update: data,
        });
    }
}
