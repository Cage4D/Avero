import {
    TEST_DRIVE,
    type EnquiryKind,
    type EnquiryState,
} from '../common/enums/enquiries.js';

interface Edge {
    from: EnquiryState;
    to: EnquiryState;
    /** Only enquiries of this type may take the edge; absent means any type. */
    only?: EnquiryKind;
}

/** The Enquiry state machine (Phase 3 §5, BR-22). Nothing goes backwards. */
const EDGES: readonly Edge[] = [
    { from: 'new', to: 'contacted' },
    { from: 'new', to: 'closed' },
    { from: 'contacted', to: 'scheduled', only: TEST_DRIVE },
    { from: 'contacted', to: 'closed' },
    { from: 'scheduled', to: 'closed' },
];

/** S-09: whether an admin may move an enquiry of `type` from `from` to `to`. */
export function canTransition(
    type: EnquiryKind,
    from: EnquiryState,
    to: EnquiryState,
): boolean {
    return EDGES.some(
        (edge) =>
            edge.from === from &&
            edge.to === to &&
            (edge.only === undefined || edge.only === type),
    );
}
