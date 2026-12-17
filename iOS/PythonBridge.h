#include <Python/Python.h>
#include <JavaScriptCore/JavaScript.h>

// A fresh JS context per evaluation, with no filesystem or native application bindings.
static PyObject *lml_eval(PyObject *self, PyObject *args) {
    const char *input;
    if (!PyArg_ParseTuple(args, "s", &input)) return NULL;
    JSGlobalContextRef context = JSGlobalContextCreate(NULL);
    JSStringRef code = JSStringCreateWithUTF8CString(input);
    JSValueRef error = NULL;
    JSValueRef result = JSEvaluateScript(context, code, NULL, NULL, 1, &error);
    JSStringRelease(code);
    PyObject *out = NULL;
    if (result && !error) {
        JSStringRef text = JSValueToStringCopy(context, result, &error);
        if (text) {
            size_t n = JSStringGetMaximumUTF8CStringSize(text);
            char *buf = malloc(n);
            if (buf) {
                JSStringGetUTF8CString(text, buf, n);
                out = PyUnicode_FromString(buf);
                free(buf);
            }
            JSStringRelease(text);
        }
    }
    JSGlobalContextRelease(context);
    if (!out) PyErr_SetString(PyExc_RuntimeError, "JavaScriptCore evaluation failed");
    return out;
}
static PyMethodDef methods_lml[] = {{"evaluate",lml_eval,METH_VARARGS,NULL},{NULL,NULL,0,NULL}};
static struct PyModuleDef module_lml = {PyModuleDef_HEAD_INIT,"lml_js",NULL,-1,methods_lml};
static PyObject *init_lml_js(void) { return PyModule_Create(&module_lml); }

// Report a failure the same way downloader.py does, so the app shows the reason.
static int lml_fail(const char *folder, const char *message) {
    char file[4096];
    snprintf(file, sizeof file, "%s/result.json", folder);
    FILE *out = fopen(file, "w");
    if (out) {
        fputs("{\"error\":\"Python 啟動失敗：", out);
        for (const char *c = message ? message : ""; *c; c++) {
            if (*c == '"' || *c == '\\') fputc('\\', out);
            if ((unsigned char)*c >= 0x20) fputc(*c, out);
        }
        fputs("\"}", out);
        fclose(out);
    }
    return -1;
}
static PyStatus lml_search_path(PyConfig *config, const char *path) {
    wchar_t *wide = Py_DecodeLocale(path, NULL);
    if (!wide) return PyStatus_NoMemory();
    PyStatus status = PyWideStringList_Append(&config->module_search_paths, wide);
    PyMem_RawFree(wide);
    return status;
}
// The usual embedded iOS setup: isolated, UTF-8 mode, and an explicit module path.
static PyStatus lml_start(const char *app) {
    PyPreConfig pre;
    PyPreConfig_InitIsolatedConfig(&pre);
    pre.utf8_mode = 1;
    PyStatus status = Py_PreInitialize(&pre);
    if (PyStatus_Exception(status)) return status;
    PyConfig config;
    PyConfig_InitIsolatedConfig(&config);
    config.write_bytecode = 0;
    config.install_signal_handlers = 0;
    config.configure_c_stdio = 0;
    config.module_search_paths_set = 1;
    char path[4096];
    snprintf(path, sizeof path, "%s/python", app);
    status = PyConfig_SetBytesString(&config, &config.home, path);
    snprintf(path, sizeof path, "%s/python/lib/python3.13", app);
    if (!PyStatus_Exception(status)) status = lml_search_path(&config, path);
    snprintf(path, sizeof path, "%s/python/lib/python3.13/lib-dynload", app);
    if (!PyStatus_Exception(status)) status = lml_search_path(&config, path);
    if (!PyStatus_Exception(status)) status = Py_InitializeFromConfig(&config);
    PyConfig_Clear(&config);
    return status;
}

// A single serial worker owns CPython. No shell or subprocess is available on iOS.
static inline int lml_download(const char *app, const char *folder) {
    static int registered = 0;
    if (!Py_IsInitialized()) {
        if (!registered && PyImport_AppendInittab("lml_js",init_lml_js) < 0) return lml_fail(folder, "lml_js");
        registered = 1;
        PyStatus status = lml_start(app);
        if (PyStatus_Exception(status)) return lml_fail(folder, status.err_msg);
        PyEval_SaveThread();
    }
    PyGILState_STATE state = PyGILState_Ensure();
    PyObject *path = PyUnicode_DecodeFSDefault(folder);
    PySys_SetObject("lml_job", path);
    Py_DECREF(path);
    int result = PyRun_SimpleString(
        "import sys\n"
        "try:\n"
        "    import downloader\n"
        "    downloader.run(sys.lml_job)\n"
        "except BaseException as error:\n"
        "    import json, pathlib\n"
        "    pathlib.Path(sys.lml_job, 'result.json').write_text(json.dumps({'error': f'{type(error).__name__}: {error}'[:250]}))\n");
    PyGILState_Release(state);
    return result;
}
