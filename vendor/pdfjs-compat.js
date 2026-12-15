/* Bridge from the project's classic scripts to the pinned PDF.js ES module.
 * getDocument is deliberately lazy; the original API returns a loading task
 * immediately even while the module is being imported. */
(function () {
    'use strict';
    const moduleUrl = new URL('./pdfjs-4.10.38/pdf.min.mjs', document.currentScript.src);
    let load;
    let engine;
    const bridge = {
        GlobalWorkerOptions: {
            workerSrc: new URL('./pdf.worker.min.mjs', moduleUrl).href
        },
        get OPS() { return engine.OPS; },
        get Util() { return engine.Util; },
        get version() { return engine && engine.version; },
        getDocument(source) {
            let actual;
            let cancelled = false;
            const task = {
                onProgress: null,
                onPassword: null,
                destroy() {
                    cancelled = true;
                    return actual ? actual.destroy() : Promise.resolve();
                }
            };
            task.promise = getEngine().then(pdf => {
                if (cancelled) throw new Error('Чтение PDF отменено.');
                const params = source instanceof URL || typeof source === 'string'
                    ? {url: source}
                    : source instanceof ArrayBuffer || ArrayBuffer.isView(source)
                        ? {data: source} : {...source};
                pdf.GlobalWorkerOptions.workerSrc = bridge.GlobalWorkerOptions.workerSrc;
                actual = pdf.getDocument({...params, isEvalSupported: false});
                actual.onProgress = task.onProgress;
                actual.onPassword = task.onPassword;
                return actual.promise;
            });
            return task;
        }
    };
    function getEngine() {
        return load || (load = import(moduleUrl.href).then(pdf => {
            engine = pdf;
            // The upstream legacy module exports a global in addition to its
            // ESM namespace; keep the classic loading task bridge in place.
            globalThis.pdfjsLib = bridge;
            return pdf;
        }).catch(error => {
            load = null;
            throw new Error('Не удалось загрузить библиотеку PDF. Обновите страницу и попробуйте ещё раз.', {cause:error});
        }));
    }
    globalThis.pdfjsLib = bridge;
})();
