import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ARTICLE_IMAGE_NOT_ON_CDN } from '../../../common/enums/journal.js';
import {
    validationFailed,
    type ValidationField,
} from '../../../common/errors/validation.js';
import { sanitizeTiptap, type TiptapNode } from '../../../lib/tiptap.js';
import { validCdnUrl } from '../../../lib/tiptap-attrs.js';

/** The content fields of an E-23 or E-24 request; absent means unchanged. */
export interface ArticleContent {
    body?: unknown;
    coverImageUrl?: string;
    ogImageUrl?: string | null;
}

const BODY_REQUIRED: ValidationField = {
    path: 'body',
    rule: 'isDefined',
    message: 'body is required',
};

/**
 * S-12 content rules: the body against the BR-27 allow-list (unknown attributes
 * dropped), and every image (body, cover, OG) on this system's CDN (D-10).
 * All issues are reported together as one VALIDATION_FAILED.
 */
@Injectable()
export class ArticleContentPolicy {
    private readonly cdnHost?: string;

    constructor(config: ConfigService) {
        this.cdnHost = config.get<string>('CDN_HOST');
    }

    /** E-23: the body is required, so a cleaned one always comes back. */
    checkCreate(content: ArticleContent & { body: unknown }): TiptapNode {
        const body = this.check(content);
        if (!body) throw validationFailed([BODY_REQUIRED]);
        return body;
    }

    /** E-24: the cleaned body, or undefined when the request leaves it alone. */
    checkUpdate(content: ArticleContent): TiptapNode | undefined {
        return this.check(content);
    }

    private check(content: ArticleContent): TiptapNode | undefined {
        const issues: ValidationField[] = [
            ...this.image('coverImageUrl', content.coverImageUrl),
            ...this.image('ogImageUrl', content.ogImageUrl),
        ];
        let body: TiptapNode | undefined;
        if (content.body !== undefined) {
            const result = sanitizeTiptap(content.body, {
                cdnHost: this.cdnHost,
            });
            if (result.ok) body = result.doc;
            else issues.push(...result.issues);
        }
        if (issues.length > 0) throw validationFailed(issues);
        return body;
    }

    private image(
        path: string,
        url: string | null | undefined,
    ): ValidationField[] {
        if (url === undefined || url === null) return [];
        return validCdnUrl(url, this.cdnHost)
            ? []
            : [{ path, rule: 'isCdnUrl', message: ARTICLE_IMAGE_NOT_ON_CDN }];
    }
}
