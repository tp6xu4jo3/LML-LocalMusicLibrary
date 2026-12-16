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

// A single serial worker owns CPython. No shell or subprocess is available on iOS.
static inline int lml_download(const char *app, const char *folder) {
    if (!Py_IsInitialized()) {
        if (PyImport_AppendInittab("lml_js",init_lml_js) < 0) return -1;
        PyConfig config;
        PyConfig_InitIsolatedConfig(&config);
        config.write_bytecode = 0;
        config.install_signal_handlers = 0;
        config.configure_c_stdio = 0;
        char home[4096];
        snprintf(home, sizeof home, "%s/python", app);
        PyStatus status = PyConfig_SetBytesString(&config, &config.home, home);
        if (!PyStatus_Exception(status)) status = Py_InitializeFromConfig(&config);
        PyConfig_Clear(&config);
        if (PyStatus_Exception(status)) return -1;
        PyEval_SaveThread();
    }
    PyGILState_STATE state = PyGILState_Ensure();
    PyObject *path = PyUnicode_DecodeFSDefault(folder);
    PySys_SetObject("lml_job", path);
    Py_DECREF(path);
    int result = PyRun_SimpleString("import downloader, sys; downloader.run(sys.lml_job)");
    PyGILState_Release(state);
    return result;
}
