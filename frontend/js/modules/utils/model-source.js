/**
 * Where the model and the LoRAs of a picture were found, in words for the screen.
 *
 *   window.modelSourceText('nai_comment')   'What NovelAI wrote into the picture'
 *
 * The metadata parser names its ways for itself ("fast_path"); a new one gets a
 * line here (backend/tests/test_names_for_the_screen.py).
 */
(function () {
    'use strict';

    // Read from what a program wrote into the picture: how the parser's name begins, and what the program is called.
    const PROGRAMS = [
        ['nai_', 'NovelAI'],
        ['webui_', 'WebUI'],
        ['forge_', 'Forge'],
        ['reforge_', 'reForge'],
        ['fooocus_', 'Fooocus'],
        ['easy_diffusion_', 'Easy Diffusion'],
        ['invokeai_', 'InvokeAI'],
        ['swarmui_', 'SwarmUI'],
        ['drawthings_', 'Draw Things'],
        ['comfyui_', 'ComfyUI'],
    ];
    const WAYS = {
        fast_path: ['modelSource.named', 'Named directly by the workflow'],
        activity_subgraph_fallback: ['modelSource.used', 'Found in the nodes that made the picture'],
        global_candidate_fallback: ['modelSource.elsewhere', 'Seen elsewhere in the workflow'],
        global_graph_fallback: ['modelSource.searched', 'Found by looking through the whole workflow'],
        workflow_widget_fallback: ['modelSource.settings', 'Read from the settings of the workflow nodes'],
        explicit_metadata: ['modelSource.written', 'Written in the picture'],
    };

    function text(key, fallback, params) {
        const translated = window.I18n?.t?.(key, params);
        return translated && translated !== key ? translated : window.I18n.format(fallback, params || {});
    }

    window.modelSourceText = function modelSourceText(value) {
        if (!value) return '';
        if (WAYS[value]) return text(...WAYS[value]);
        const [, program] = PROGRAMS.find(([start]) => String(value).startsWith(start)) || [];
        if (program) return text('modelSource.program', 'What {program} wrote into the picture', { program });
        return text(...WAYS.explicit_metadata);
    };
})();
