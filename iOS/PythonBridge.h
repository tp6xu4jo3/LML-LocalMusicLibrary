#include <Python/Python.h>

// A single serial worker owns CPython. No shell or subprocess is available on iOS.
static inline int lml_download(const char *app, const char *folder) {
    if (!Py_IsInitialized()) {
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
